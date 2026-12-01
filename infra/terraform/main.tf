data "aws_caller_identity" "me" {}

# The default VPC every account has: public subnets with an internet gateway, no NAT gateway (no cost).
data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}

locals {
  account_id = data.aws_caller_identity.me.account_id
  bucket     = "${var.project}-${local.account_id}"
  is_arm     = startswith(var.instance_type, "t4g")
}

# Latest Amazon Linux 2023 image, looked up from AWS's public parameter.
data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-${local.is_arm ? "arm64" : "x86_64"}"
}

# ---------- S3 ----------
resource "aws_s3_bucket" "files" {
  bucket        = local.bucket
  force_destroy = true # lets "terraform destroy" delete a non-empty bucket. Learning only!
}

resource "aws_s3_bucket_public_access_block" "files" {
  bucket                  = aws_s3_bucket.files.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ---------- IAM role for the EC2 instance ----------
resource "aws_iam_role" "ec2" {
  name               = "${var.project}-ec2-role"
  assume_role_policy = file("${path.module}/../../deploy/iam/ec2-trust-policy.json")
}

resource "aws_iam_role_policy" "ec2_app" {
  name = "app-access"
  role = aws_iam_role.ec2.id
  policy = replace(replace(file("${path.module}/../../deploy/iam/ec2-app-policy.json"),
  "BUCKET_NAME", local.bucket), "ACCOUNT_ID", local.account_id)
}

resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.ec2.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy_attachment" "cw_agent" {
  role       = aws_iam_role.ec2.name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

resource "aws_iam_instance_profile" "ec2" {
  name = "${var.project}-ec2-profile"
  role = aws_iam_role.ec2.name
}

# ---------- Security group ----------
resource "aws_security_group" "app" {
  name        = "${var.project}-app-sg"
  description = "App port from my IP only. No SSH: use Session Manager."
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "App from my IP"
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = [var.my_ip_cidr]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ---------- EC2 ----------
resource "aws_instance" "app" {
  ami                         = data.aws_ssm_parameter.al2023.value
  instance_type               = var.instance_type
  subnet_id                   = data.aws_subnets.default.ids[0]
  vpc_security_group_ids      = [aws_security_group.app.id]
  iam_instance_profile        = aws_iam_instance_profile.ec2.name
  associate_public_ip_address = true # costs ~$0.005/hour while the instance runs
  user_data                   = file("${path.module}/../../deploy/ec2/user-data.sh")

  metadata_options {
    http_tokens = "required" # IMDSv2 only
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 8
  }

  tags = {
    Name = var.project
    App  = "notes-app" # deploy-ec2.yml finds the instance by this tag
  }

  lifecycle {
    ignore_changes = [ami] # don't replace the instance every time a new AMI is published
  }
}

resource "aws_cloudwatch_log_group" "ec2" {
  name              = "/notes-app/ec2"
  retention_in_days = 3
}

# ---------- App settings in SSM Parameter Store (standard tier = free) ----------
resource "aws_ssm_parameter" "s3_bucket" {
  name  = "/notes-app/S3_BUCKET"
  type  = "String"
  value = local.bucket
}

# ---------- Optional RDS PostgreSQL ----------
resource "aws_security_group" "db" {
  count       = var.create_rds ? 1 : 0
  name        = "${var.project}-db-sg"
  description = "Postgres only from the app security group"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.app.id]
  }
}

resource "random_password" "db" {
  count   = var.create_rds ? 1 : 0
  length  = 24
  special = false
}

resource "aws_db_instance" "db" {
  count                   = var.create_rds ? 1 : 0
  identifier              = "${var.project}-db"
  engine                  = "postgres"
  engine_version          = "18"
  instance_class          = var.db_instance_class
  allocated_storage       = 20
  storage_type            = "gp3"
  db_name                 = "notes"
  username                = "notes"
  password                = random_password.db[0].result
  vpc_security_group_ids  = [aws_security_group.db[0].id]
  publicly_accessible     = false
  multi_az                = false
  backup_retention_period = 0 # no automated backups: cheaper, fine for a throwaway learning DB
  skip_final_snapshot     = true
  deletion_protection     = false
  apply_immediately       = true
}

resource "aws_ssm_parameter" "db_url" {
  count = var.create_rds ? 1 : 0
  name  = "/notes-app/DB_URL"
  type  = "String"
  value = "jdbc:postgresql://${aws_db_instance.db[0].address}:5432/notes"
}

resource "aws_ssm_parameter" "db_username" {
  count = var.create_rds ? 1 : 0
  name  = "/notes-app/DB_USERNAME"
  type  = "String"
  value = "notes"
}

resource "aws_ssm_parameter" "db_password" {
  count = var.create_rds ? 1 : 0
  name  = "/notes-app/DB_PASSWORD"
  type  = "SecureString"
  value = random_password.db[0].result
}

# ---------- Optional: GitHub Actions OIDC deploy role ----------
resource "aws_iam_openid_connect_provider" "github" {
  count          = var.github_repo == "" ? 0 : 1
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "github_deploy" {
  count = var.github_repo == "" ? 0 : 1
  name  = "notes-github-deploy"
  assume_role_policy = replace(replace(file("${path.module}/../../deploy/iam/github-oidc-trust-policy.json"),
  "ACCOUNT_ID", local.account_id), "GITHUB_OWNER/GITHUB_REPO", var.github_repo)
}

resource "aws_iam_role_policy" "github_deploy" {
  count = var.github_repo == "" ? 0 : 1
  name  = "deploy"
  role  = aws_iam_role.github_deploy[0].id
  policy = replace(replace(file("${path.module}/../../deploy/iam/github-deploy-policy.json"),
  "BUCKET_NAME", local.bucket), "ACCOUNT_ID", local.account_id)
}
