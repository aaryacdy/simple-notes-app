variable "region" {
  type    = string
  default = "us-east-1"
}

variable "project" {
  type    = string
  default = "notes-app"
}

variable "my_ip_cidr" {
  description = "Your public IP with /32, e.g. 203.0.113.10/32 (curl https://checkip.amazonaws.com). Only this IP can reach port 8050."
  type        = string
}

variable "instance_type" {
  description = "t3.micro (x86) or t4g.micro (ARM, a bit cheaper)."
  type        = string
  default     = "t3.micro"
}

variable "create_rds" {
  description = "Create a PostgreSQL RDS instance. It is the most expensive part, so it is off by default."
  type        = bool
  default     = false
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "github_repo" {
  description = "owner/repo allowed to deploy through GitHub Actions OIDC. Leave empty to skip."
  type        = string
  default     = ""
}
