# Learn AWS by deploying notes-app (on a tiny budget)

This guide takes you from "new AWS account" to "app on EC2 with RDS, S3, CloudWatch, Parameter Store, CI/CD, containers and Terraform", one stage at a time. Every stage lists **what it costs**, **what you learn**, and **how to tear it down**.

Assumptions: region **us-east-1**, an AWS **Free plan** account with **$100 credit**, and about **74 days** left on the plan. Prices below are us-east-1 on-demand list prices at the time of writing, rounded. Always check the [AWS Pricing Calculator](https://calculator.aws/) and your **Billing and Cost Management** console, because prices change.

---

## Contents

- [The 7 golden rules for saving credit](#the-7-golden-rules-for-saving-credit)
- [Cost cheat sheet](#cost-cheat-sheet)
- [How much will this whole guide cost?](#how-much-will-this-whole-guide-cost)
- [Stage 0: Run it locally (free)](#stage-0-run-it-locally-free)
- [Stage 1: Lock down the account and set budget alerts](#stage-1-lock-down-the-account-and-set-budget-alerts)
- [Stage 2: Networking basics (VPC, subnets, security groups)](#stage-2-networking-basics-vpc-subnets-security-groups)
- [Stage 3: S3 bucket](#stage-3-s3-bucket)
- [Stage 4: IAM role for the server](#stage-4-iam-role-for-the-server)
- [Stage 5: EC2, running the jar](#stage-5-ec2-running-the-jar)
- [Stage 6: Configuration with SSM Parameter Store](#stage-6-configuration-with-ssm-parameter-store)
- [Stage 7: RDS PostgreSQL](#stage-7-rds-postgresql)
- [Stage 8: CloudWatch logs, metrics and alarms](#stage-8-cloudwatch-logs-metrics-and-alarms)
- [Stage 9: CI/CD with GitHub Actions](#stage-9-cicd-with-github-actions)
- [Stage 10 (optional): Docker, ECR and ECS Fargate](#stage-10-optional-docker-ecr-and-ecs-fargate)
- [Stage 11 (optional): Infrastructure as Code with Terraform](#stage-11-optional-infrastructure-as-code-with-terraform)
- [Final teardown checklist](#final-teardown-checklist)
- [Troubleshooting](#troubleshooting)
- [What to learn next](#what-to-learn-next)

---

## The 7 golden rules for saving credit

1. **Stop or delete what you are not using.** A running EC2 instance and a running RDS database are billed every hour, even if nobody calls them. Finish a session, then stop them.
2. **Never create a NAT Gateway.** About **$33/month** each, plus data. Our design puts the server in a public subnet with a locked-down security group, so no NAT is needed.
3. **Avoid load balancers unless you are doing a short exercise.** An Application Load Balancer is about **$16/month** minimum.
4. **Public IPv4 addresses cost money:** **$0.005/hour** each (about **$3.60/month**), including Elastic IPs that are not attached. We use the auto-assigned public IP, which goes away (and stops costing) when the instance is stopped.
5. **Use the smallest sizes:** `t3.micro`/`t4g.micro` for EC2, `db.t4g.micro`/`db.t3.micro` for RDS, single-AZ, 20 GB storage, no Multi-AZ, no Performance Insights paid tier.
6. **Tag everything** with `Project=notes-app`. Then you can find every leftover resource in one search.
7. **Set budget alerts on day one** (Stage 1), so AWS emails you before credit disappears.

Things that look scary but are **free or nearly free** for us: VPC, subnets, security groups, IAM, SSM Parameter Store (standard), S3 at this size, CloudWatch basic metrics, CloudWatch Logs under 5 GB, SNS emails, ECR for a few small images, GitHub Actions on GitHub's runners.

## Cost cheat sheet

| Resource | Price (us-east-1) | Per month if left on 24/7 | Charged when "stopped"? |
|---|---|---|---|
| EC2 `t3.micro` (x86) | $0.0104/hour | ~$7.60 | No (instance hours stop) |
| EC2 `t4g.micro` (ARM) | $0.0084/hour | ~$6.10 | No |
| Public IPv4 address | $0.005/hour | ~$3.65 | Auto-assigned IP: no (released). Elastic IP: **yes** |
| EBS gp3 root disk 8 GB | $0.08/GB-month | ~$0.64 | **Yes**, until the volume is deleted |
| RDS `db.t4g.micro` PostgreSQL single-AZ | ~$0.016/hour | ~$11.70 | No (but AWS restarts a stopped DB after 7 days) |
| RDS `db.t3.micro` PostgreSQL single-AZ | ~$0.018/hour | ~$13.10 | No |
| RDS storage gp3 20 GB | $0.115/GB-month | ~$2.30 | **Yes** |
| S3 Standard | $0.023/GB-month | cents | n/a |
| SSM Parameter Store (standard) | free | $0 | n/a |
| Secrets Manager | $0.40/secret-month | $0.40 per secret | n/a |
| CloudWatch Logs | $0.50/GB ingested (5 GB/month free) | ~$0 for us | n/a |
| ECR storage | $0.10/GB-month | ~$0.03 for a 300 MB image | n/a |
| Fargate 0.25 vCPU + 1 GB | ~$0.0146/hour + public IP | ~$14.30 | Only while a task runs |
| **NAT Gateway** (avoid) | $0.045/hour + $0.045/GB | **~$33** | n/a |
| **Application Load Balancer** (avoid) | ~$0.0225/hour + usage | **~$16+** | n/a |
| **Interface VPC endpoint** (avoid) | $0.01/hour per AZ | ~$7.30 per AZ | n/a |

**About the Free plan:** new accounts get $100 credit at sign-up and can earn up to **$100 more** by finishing short activities in the console (for example: launch an EC2 instance, set up a budget, create an RDS database, build a Lambda function, try Amazon Bedrock). This guide covers three of those naturally. Look for the "Explore AWS" or credits section on the Billing console home page to see which ones are open to you. When the plan period ends (or the credit runs out), AWS closes the account unless you upgrade it to a paid plan, and resources can be deleted, so don't keep anything important only in this account.

## How much will this whole guide cost?

| Approach | Rough total over ~74 days |
|---|---|
| EC2 + public IP + RDS left on 24/7 the whole time | ~$60 to $65 (works, but wastes credit) |
| EC2 on 24/7, RDS only during Stage 7 (about a week) | ~$32 |
| **Recommended:** stop EC2 and RDS after every study session (about 3 hours/day) | **~$10 to $15** |
| Everything built with Terraform, `terraform destroy` after each session | ~$5 to $10 |

---

## Stage 0: Run it locally (free)

**You learn:** what the app does, how environment-variable config works, Docker.

Install: **JDK 25** (the current Java LTS, for example Eclipse Temurin or Amazon Corretto), **Docker Desktop**, **Git**, and the **AWS CLI v2** ([install guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)). You don't need to install Gradle: the project ships the **Gradle wrapper** (`./gradlew`), which downloads the right Gradle version (9.9) the first time. On Windows, run the commands in this guide in **Git Bash** or **WSL** so the Bash syntax works (or use `gradlew.bat`).

The app uses **PostgreSQL 18** everywhere: in Docker on your laptop, in Docker on EC2 (Stage 5), then on RDS (Stage 7). **Flyway** creates the tables from `src/main/resources/db/migration`, and Hibernate only validates that the entities match them.

```bash
./gradlew build                           # compiles and runs the tests (they start PostgreSQL with Testcontainers)

# Option A: database in Docker, app from Gradle (or from your IDE)
docker compose up -d db
./gradlew bootRun
./scripts/smoke-test.sh http://localhost:8080

# Option B: everything in containers
docker compose up --build
./scripts/smoke-test.sh http://localhost:8080
docker compose down -v                    # -v also deletes the database volume

# Option C: no compose at all, a throw-away PostgreSQL container started by Testcontainers
./gradlew bootTestRun
```

Open **http://localhost:8080/** in your browser. That is the app's web page (plain HTML/CSS/JS in `src/main/resources/static`, no build step): you can add, edit and delete notes there. Its header shows the **host**, **database** and **S3 bucket** the app is using (the same data as `GET /api/info`). You will watch these change as you move the app onto AWS.

---

## Stage 1: Lock down the account and set budget alerts

**Cost:** $0. **You learn:** root vs IAM users, MFA, least privilege, AWS Budgets, the CLI.

### 1.1 Protect the root user
1. Sign in as the root user (the email you signed up with).
2. Top-right menu > **Security credentials** > **Assign MFA device**. Use an authenticator app.
3. Don't create access keys for root. From now on you only use root for billing and account settings.

### 1.2 Create your everyday admin user
1. Open **IAM** > **Users** > **Create user**. Name: `admin-<yourname>`.
2. Tick **Provide user access to the AWS Management Console**, set a password.
3. Permissions: **Attach policies directly** > `AdministratorAccess`. (Fine for a personal learning account. In a company you would get narrower permissions.)
4. Create the user, sign out, sign in with the new user's sign-in URL, and **add MFA** to this user as well (IAM > Users > your user > Security credentials).
5. Still under Security credentials: **Create access key** > "Command Line Interface (CLI)". Copy both values.

> 💡 The more modern way is **IAM Identity Center** with `aws configure sso` (short-lived credentials, no keys on disk). It is worth switching to once you are comfortable. Never commit access keys to Git.

### 1.3 Configure the CLI

```bash
aws configure
# AWS Access Key ID:     <paste>
# AWS Secret Access Key: <paste>
# Default region name:   us-east-1
# Default output format: json

aws sts get-caller-identity      # shows your account and user: the CLI works
```

### 1.4 Budget alerts (do this now)
Console: **Billing and Cost Management** > **Budgets** > **Create budget**.

1. Template **Zero spend budget**: emails you as soon as anything costs more than $0.01 of real money.
2. Template **Monthly cost budget**: amount **$10**, your email. Then edit it and add alerts at **50%, 80% and 100% of actual** and **100% of forecasted** cost.

> On a Free plan, usage is paid from credits. Budgets track cost **before** credits by default, which is what you want: they warn you about how fast you are using credit. Setting up a budget also counts toward the Free plan credit activities.

Also open **Billing** > **Credits** (or the Free plan widget on the Billing home page) and note your credit balance and end date.

### 1.5 Shell variables used in the rest of the guide
Run these in every new terminal before you continue. Everything below uses them.

```bash
export AWS_REGION=us-east-1
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export BUCKET=notes-app-$ACCOUNT_ID                  # bucket names are global, so include the account id
export MY_IP=$(curl -s https://checkip.amazonaws.com)/32
export VPC_ID=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
echo $ACCOUNT_ID $BUCKET $MY_IP $VPC_ID
```

(Your home IP can change. If the app stops answering later, re-run the `MY_IP` line and update the security group rule.)

**Teardown:** nothing to remove. Keep the budgets.

---

## Stage 2: Networking basics (VPC, subnets, security groups)

**Cost:** $0. **You learn:** VPC, subnets, internet gateway, route tables, security groups, what costs money in networking.

Every account has a **default VPC** in each region. We use it, because building a custom VPC with private subnets would push you toward a NAT Gateway (~$33/month).

```bash
# The VPC (a private network, 172.31.0.0/16)
aws ec2 describe-vpcs --vpc-ids $VPC_ID --query 'Vpcs[0].CidrBlock'

# One default subnet per Availability Zone (AZ = one data center group)
aws ec2 describe-subnets --filters Name=vpc-id,Values=$VPC_ID \
  --query 'Subnets[].[AvailabilityZone,SubnetId,CidrBlock,MapPublicIpOnLaunch]' --output table

# The route table: 0.0.0.0/0 -> igw-... makes these subnets "public"
aws ec2 describe-route-tables --filters Name=vpc-id,Values=$VPC_ID \
  --query 'RouteTables[].Routes[]' --output table
```

Key ideas:
- A subnet is **public** if its route table sends `0.0.0.0/0` to an **Internet Gateway** (free). It is **private** if not. Private subnets need a NAT Gateway (paid) to reach the internet.
- A **security group** is a stateful firewall around one resource. Inbound rules list who may connect. Return traffic is allowed automatically.
- A **network ACL** is a stateless firewall around a whole subnet. Leave the defaults.

Create the security group for the app. It allows **only your IP**, on **port 8080 only**. There is no SSH port 22: we use Session Manager instead (Stage 5).

```bash
export APP_SG=$(aws ec2 create-security-group --group-name notes-app-sg \
  --description "notes-app: 8080 from my IP" --vpc-id $VPC_ID \
  --tag-specifications 'ResourceType=security-group,Tags=[{Key=Project,Value=notes-app}]' \
  --query GroupId --output text)
aws ec2 authorize-security-group-ingress --group-id $APP_SG --protocol tcp --port 8080 --cidr $MY_IP
echo $APP_SG
```

**Teardown** (at the very end, after the instance is gone): `aws ec2 delete-security-group --group-id $APP_SG`

> In a new terminal, get the id back with:
> `export APP_SG=$(aws ec2 describe-security-groups --filters Name=group-name,Values=notes-app-sg --query 'SecurityGroups[0].GroupId' --output text)`

---

## Stage 3: S3 bucket

**Cost:** cents. **You learn:** buckets, objects, keys, Block Public Access, pre-signed URLs.

```bash
aws s3api create-bucket --bucket $BUCKET          # us-east-1 needs no location constraint
aws s3api put-public-access-block --bucket $BUCKET \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-tagging --bucket $BUCKET --tagging 'TagSet=[{Key=Project,Value=notes-app}]'

# Build the jar and upload it. S3 is how we ship the jar to EC2.
./gradlew bootJar                         # -> build/libs/notes-app.jar
aws s3 cp build/libs/notes-app.jar s3://$BUCKET/releases/notes-app.jar
aws s3 ls s3://$BUCKET --recursive --human-readable
```

Optional: test uploads from your laptop now. Your CLI user's credentials are picked up by the SDK.

```bash
docker compose up -d db
S3_BUCKET=$BUCKET AWS_REGION=us-east-1 ./gradlew bootRun
./scripts/smoke-test.sh http://localhost:8080     # "upload" now returns a note with hasAttachment=true
```

Open the `url` from the "download link" step in a browser: that is a **pre-signed URL**. The bucket is private, but the link carries a time-limited signature.

**Teardown** (at the end): `aws s3 rb s3://$BUCKET --force` (deletes all objects and the bucket).

---

## Stage 4: IAM role for the server

**Cost:** $0. **You learn:** IAM roles, trust policies vs permission policies, instance profiles, least privilege.

An **IAM role** is an identity with no password and no keys. EC2 can "assume" it and gets short-lived credentials automatically. This is why the app has no keys in its config.

- `deploy/iam/ec2-trust-policy.json`: **who** may use the role (the EC2 service).
- `deploy/iam/ec2-app-policy.json`: **what** the role may do (only our bucket, only parameters under `/notes-app`).

```bash
sed "s/BUCKET_NAME/$BUCKET/g; s/ACCOUNT_ID/$ACCOUNT_ID/g" deploy/iam/ec2-app-policy.json > /tmp/ec2-app-policy.json

aws iam create-role --role-name notes-app-ec2-role \
  --assume-role-policy-document file://deploy/iam/ec2-trust-policy.json \
  --tags Key=Project,Value=notes-app
aws iam put-role-policy --role-name notes-app-ec2-role --policy-name app-access \
  --policy-document file:///tmp/ec2-app-policy.json

# AWS managed policies: Session Manager access, and the CloudWatch agent (Stage 8)
aws iam attach-role-policy --role-name notes-app-ec2-role \
  --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
aws iam attach-role-policy --role-name notes-app-ec2-role \
  --policy-arn arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy

# EC2 attaches roles through an "instance profile" wrapper
aws iam create-instance-profile --instance-profile-name notes-app-ec2-profile
aws iam add-role-to-instance-profile --instance-profile-name notes-app-ec2-profile \
  --role-name notes-app-ec2-role
```

**Teardown** (at the end):
```bash
aws iam remove-role-from-instance-profile --instance-profile-name notes-app-ec2-profile --role-name notes-app-ec2-role
aws iam delete-instance-profile --instance-profile-name notes-app-ec2-profile
aws iam detach-role-policy --role-name notes-app-ec2-role --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
aws iam detach-role-policy --role-name notes-app-ec2-role --policy-arn arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy
aws iam delete-role-policy --role-name notes-app-ec2-role --policy-name app-access
aws iam delete-role --role-name notes-app-ec2-role
```

---

## Stage 5: EC2, running the jar

**Cost:** ~$0.015/hour while running (`t3.micro` + public IPv4), about **$0.05 for a 3-hour session**. Disk: ~$0.02/day, even when stopped. **You learn:** AMIs, instance types, user data, IMDSv2, Session Manager, systemd, stop vs terminate.

### 5.1 Launch

`deploy/ec2/user-data.sh` runs once on first boot. It installs Java 25 (Amazon Corretto), Docker and the CloudWatch agent, starts **PostgreSQL 18 in a Docker container** on the instance (listening on 127.0.0.1 only, data on the EBS disk), creates a `notes` system user, a systemd service, a 1 GB swap file (a 1 GB RAM instance needs it for Java + PostgreSQL), and `/opt/notes-app/deploy.sh`. Read it, it is short.

Running the database on the same instance is free and is how many small apps start. It is also the "before" picture for Stage 7, where you move to a managed database and compare.

```bash
# Latest Amazon Linux 2023 image id, from a public AWS parameter
AMI=$(aws ssm get-parameter --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 \
  --query Parameter.Value --output text)

export INSTANCE_ID=$(aws ec2 run-instances \
  --image-id $AMI --instance-type t3.micro \
  --security-group-ids $APP_SG \
  --iam-instance-profile Name=notes-app-ec2-profile \
  --user-data file://deploy/ec2/user-data.sh \
  --metadata-options HttpTokens=required \
  --block-device-mappings 'DeviceName=/dev/xvda,Ebs={VolumeSize=8,VolumeType=gp3,DeleteOnTermination=true}' \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=notes-app},{Key=App,Value=notes-app},{Key=Project,Value=notes-app}]' \
                       'ResourceType=volume,Tags=[{Key=Project,Value=notes-app}]' \
  --query 'Instances[0].InstanceId' --output text)

aws ec2 wait instance-status-ok --instance-ids $INSTANCE_ID     # 2 to 4 minutes
```

(If the role was created seconds ago and you get "Invalid IAM Instance Profile", wait 10 seconds and run it again.)

> **ARM option:** `t4g.micro` is ~20% cheaper. Use the `...-arm64` AMI parameter instead of `...-x86_64`. The jar is the same: Java runs on both.

> **Console way:** EC2 > Launch instance > Amazon Linux 2023, `t3.micro`, "Proceed without a key pair", choose the default VPC and `notes-app-sg`, Advanced details > IAM instance profile `notes-app-ec2-profile`, Metadata version "V2 only", paste `user-data.sh` into **User data**. Launching your first instance also counts toward the Free plan credit activities.

### 5.2 Connect without SSH keys (Session Manager)

Console: EC2 > Instances > select `notes-app` > **Connect** > **Session Manager** > Connect. Or from your terminal (needs the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)):

```bash
aws ssm start-session --target $INSTANCE_ID
```

Look around on the instance:
```bash
sudo cat /var/log/cloud-init-output.log | tail -20   # did user data finish?
java -version
cat /etc/notes-app.env
sudo docker ps                                        # the notes-db PostgreSQL container
sudo docker exec -it notes-db psql -U notes -d notes -c '\dt'   # tables Flyway created
TOKEN=$(curl -s -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60")
curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/iam/security-credentials/
# ^ this is where the SDK gets the role's temporary credentials (IMDSv2)
exit
```

### 5.3 Deploy the jar

The easy way, from your laptop:
```bash
./scripts/deploy-to-ec2.sh
```
It builds, uploads the jar to S3, and uses **SSM Run Command** to run `deploy.sh` on the instance, which downloads the jar from S3 (using the instance role) and restarts the service. Then:

```bash
DNS=$(aws ec2 describe-instances --instance-ids $INSTANCE_ID \
  --query 'Reservations[0].Instances[0].PublicDnsName' --output text)
./scripts/smoke-test.sh http://$DNS:8080
```

Open `http://<DNS>:8080/` in your browser: the web page is now served from EC2. Its header shows the EC2 host name and `PostgreSQL 18.x` (the container on the instance). File uploads are greyed out for now: Stage 6 turns them on.

On the instance you can see the service like any Linux service:
```bash
sudo systemctl status notes-app
sudo tail -f /var/log/notes-app/app.log
```

### 5.4 Stop vs terminate (important for your credit)

```bash
aws ec2 stop-instances --instance-ids $INSTANCE_ID     # end of a study session
aws ec2 start-instances --instance-ids $INSTANCE_ID    # next session
```

- **Stopped:** no instance charge, no public IP charge. The 8 GB disk is still billed (~$0.02/day). On restart you get a **new public IP and DNS name** (that is normal; an Elastic IP would keep it fixed but costs $3.65/month).
- Your notes survive a stop/start, because the PostgreSQL data lives on the EBS disk. They are lost if you **terminate** the instance. That is one reason to use RDS (Stage 7).
- **Terminated:** the instance and its disk are deleted for good.

**Teardown:** `aws ec2 terminate-instances --instance-ids $INSTANCE_ID`

---

## Stage 6: Configuration with SSM Parameter Store

**Cost:** $0 (standard parameters are free). **You learn:** externalized config, SecureString, KMS, Parameter Store vs Secrets Manager.

At start-up, `/opt/notes-app/start.sh` reads every parameter under `/notes-app/` and turns it into an environment variable, so `/notes-app/S3_BUCKET` becomes `S3_BUCKET`. Spring then picks it up from `application.yml`.

```bash
aws ssm put-parameter --name /notes-app/S3_BUCKET --type String --value $BUCKET
aws ssm get-parameters-by-path --path /notes-app --query 'Parameters[].[Name,Value]' --output table

# Restart the app so it reads the new value
aws ssm send-command --instance-ids $INSTANCE_ID --document-name AWS-RunShellScript \
  --parameters 'commands=["sudo systemctl restart notes-app"]'

./scripts/smoke-test.sh http://$DNS:8080     # upload works now, using the instance role
# or reload the web page: "Attach file" is enabled; the file goes to S3, "Download" opens a pre-signed S3 link
aws s3 ls s3://$BUCKET/notes/ --recursive
```

**Parameter Store or Secrets Manager?**

| | Parameter Store (standard) | Secrets Manager |
|---|---|---|
| Price | Free | $0.40 per secret per month + API calls |
| Encryption | `SecureString` with KMS (free AWS managed key) | Always encrypted |
| Automatic rotation | No | Yes (for example RDS passwords) |
| Good for | Config and simple secrets while learning | Production DB credentials that must rotate |

We use Parameter Store. If you want to try Secrets Manager, create one secret, read it with `aws secretsmanager get-secret-value`, and delete it the same day (deletion has a 7 to 30 day recovery window; use `--force-delete-without-recovery` to delete it at once).

**Teardown:** `aws ssm delete-parameters --names /notes-app/S3_BUCKET`

---

## Stage 7: RDS PostgreSQL

**Cost:** ~$0.016/hour for `db.t4g.micro` (~$0.39/day) + ~$0.08/day storage, even when stopped. **Create it when you start this stage, and delete it when you finish.** About **$2 to $3 for a week** of learning if you stop it between sessions. **You learn:** self-managed vs managed databases, DB security groups, endpoints, Flyway against a fresh database, stop/start, snapshots.

### 7.1 Security group: only the app may connect

This is a key AWS pattern: the DB's inbound rule points at the **app's security group**, not at an IP address.

```bash
export DB_SG=$(aws ec2 create-security-group --group-name notes-db-sg \
  --description "notes-app: Postgres from app SG" --vpc-id $VPC_ID \
  --tag-specifications 'ResourceType=security-group,Tags=[{Key=Project,Value=notes-app}]' \
  --query GroupId --output text)
aws ec2 authorize-security-group-ingress --group-id $DB_SG --protocol tcp --port 5432 --source-group $APP_SG
```

### 7.2 Create the database (5 to 10 minutes)

```bash
DB_PASSWORD=$(openssl rand -base64 30 | tr -dc 'A-Za-z0-9' | head -c 24)

aws rds create-db-instance \
  --db-instance-identifier notes-db \
  --engine postgres --engine-version 18 \
  --db-instance-class db.t4g.micro \
  --allocated-storage 20 --storage-type gp3 \
  --db-name notes --master-username notes --master-user-password "$DB_PASSWORD" \
  --vpc-security-group-ids $DB_SG \
  --no-publicly-accessible --no-multi-az \
  --backup-retention-period 0 --no-deletion-protection \
  --tags Key=Project,Value=notes-app

aws rds wait db-instance-available --db-instance-identifier notes-db
DB_HOST=$(aws rds describe-db-instances --db-instance-identifier notes-db \
  --query 'DBInstances[0].Endpoint.Address' --output text)
echo $DB_HOST
```

Why these flags:
- `--no-publicly-accessible`: no public IP, so it can't be reached from the internet (and no IPv4 charge).
- `--no-multi-az`: one copy. Multi-AZ doubles the price.
- `--backup-retention-period 0`: no automated backups. Fine for a throwaway learning DB, never in production.
- `--storage-type gp3 --allocated-storage 20`: the smallest allowed, same price as gp2 with better baseline performance.

(Creating an RDS database also counts toward the Free plan credit activities.)

### 7.3 Point the app at it through Parameter Store

```bash
aws ssm put-parameter --name /notes-app/DB_URL --type String --value "jdbc:postgresql://$DB_HOST:5432/notes"
aws ssm put-parameter --name /notes-app/DB_USERNAME --type String --value notes
aws ssm put-parameter --name /notes-app/DB_PASSWORD --type SecureString --value "$DB_PASSWORD"
# Optional: watch Hibernate's SQL in the log
aws ssm put-parameter --name /notes-app/LOGGING_LEVEL_ORG_HIBERNATE_SQL --type String --value DEBUG

aws ssm send-command --instance-ids $INSTANCE_ID --document-name AWS-RunShellScript \
  --parameters 'commands=["sudo systemctl restart notes-app"]'
./scripts/smoke-test.sh http://$DNS:8080
```

The web page header (and `/api/info`) now shows the RDS PostgreSQL version. On first start against the empty RDS database, **Flyway** ran `V1__create_notes.sql` (look for `Migrating schema` in the log). The notes you made in the local container are not copied over: this is a new database.

Compare the two: the local container was free, but you were responsible for its backups, upgrades and disk. RDS costs money and does those for you. You can stop the local container now to free memory: `sudo docker stop notes-db` (start it again with `sudo docker start notes-db` if you go back to it).

Look inside the DB from the instance (Session Manager):
```bash
sudo dnf install -y postgresql17      # psql client (an older client can talk to a newer server)
psql "host=<DB_HOST> dbname=notes user=notes"      # paste the password when asked
\dt
select id, title, attachment_key from notes;
select version, description, installed_on from flyway_schema_history;
\q
```

### 7.4 Save money between sessions

```bash
aws rds stop-db-instance --db-instance-identifier notes-db
aws rds start-db-instance --db-instance-identifier notes-db
```
A stopped DB is **started again automatically after 7 days**. If you won't need it for a while, delete it.

Learning extra: take a manual snapshot (`aws rds create-db-snapshot --db-instance-identifier notes-db --db-snapshot-identifier notes-snap-1`), then look at how you would restore it. Delete the snapshot afterwards (snapshots cost ~$0.095/GB-month).

**Teardown** (when you are done with RDS):
```bash
aws rds delete-db-instance --db-instance-identifier notes-db --skip-final-snapshot --delete-automated-backups
aws rds wait db-instance-deleted --db-instance-identifier notes-db
aws ec2 delete-security-group --group-id $DB_SG
aws ssm delete-parameters --names /notes-app/DB_URL /notes-app/DB_USERNAME /notes-app/DB_PASSWORD /notes-app/LOGGING_LEVEL_ORG_HIBERNATE_SQL
aws ssm send-command --instance-ids $INSTANCE_ID --document-name AWS-RunShellScript \
  --parameters 'commands=["sudo docker start notes-db", "sudo systemctl restart notes-app"]'     # back to the local container
```

---

## Stage 8: CloudWatch logs, metrics and alarms

**Cost:** $0 within the always-free limits (5 GB logs, 10 alarms, basic metrics). **You learn:** log groups and streams, the CloudWatch agent, Logs Insights, metrics, alarms, SNS.

### 8.1 Ship the app log to CloudWatch Logs

The agent's config (`deploy/cloudwatch/amazon-cloudwatch-agent.json`) sends `/var/log/notes-app/app.log` to the log group `/notes-app/ec2`. We create the group ourselves with **3-day retention** (by default logs are kept forever, and you pay for storage forever). Then we store the agent config in Parameter Store (the agent's policy can read parameters named `AmazonCloudWatch-*`) and tell the agent to load it:

```bash
aws logs create-log-group --log-group-name /notes-app/ec2
aws logs put-retention-policy --log-group-name /notes-app/ec2 --retention-in-days 3

aws ssm put-parameter --name AmazonCloudWatch-notes-app --type String \
  --value file://deploy/cloudwatch/amazon-cloudwatch-agent.json

aws ssm send-command --instance-ids $INSTANCE_ID --document-name AWS-RunShellScript \
  --parameters 'commands=["sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s -c ssm:AmazonCloudWatch-notes-app"]'
```

Make a few requests, then: Console > **CloudWatch** > **Log groups** > `/notes-app/ec2`. Or tail it live:
```bash
aws logs tail /notes-app/ec2 --follow
```

Try **Logs Insights** (CloudWatch > Logs Insights, pick `/notes-app/ec2`):
```
fields @timestamp, @message
| filter @message like /ERROR|WARN/
| sort @timestamp desc
| limit 20
```
(Insights charges $0.005 per GB scanned, which is nothing for our tiny logs.)

### 8.2 Metrics and an alarm

EC2 sends basic metrics (CPU, network, disk I/O) every 5 minutes for free. Look at CloudWatch > Metrics > EC2 > Per-Instance Metrics.

Create an email alarm for high CPU:
```bash
TOPIC=$(aws sns create-topic --name notes-alerts --query TopicArn --output text)
aws sns subscribe --topic-arn $TOPIC --protocol email --notification-endpoint you@example.com
# confirm the subscription from the email AWS sends you

aws cloudwatch put-metric-alarm --alarm-name notes-high-cpu \
  --namespace AWS/EC2 --metric-name CPUUtilization --dimensions Name=InstanceId,Value=$INSTANCE_ID \
  --statistic Average --period 300 --evaluation-periods 1 --threshold 70 \
  --comparison-operator GreaterThanThreshold --alarm-actions $TOPIC
```

Test it on the instance with `yes > /dev/null &` for 10 minutes, then `kill %1`. Note how a `t3.micro` uses **CPU credits** (burstable instance): look at the `CPUCreditBalance` metric.

> ⚠️ Avoid **detailed monitoring** (1-minute metrics) and many **custom metrics** ($0.30 each per month) while learning.

**Teardown:**
```bash
aws cloudwatch delete-alarms --alarm-names notes-high-cpu
aws sns delete-topic --topic-arn $TOPIC
aws logs delete-log-group --log-group-name /notes-app/ec2
aws ssm delete-parameter --name AmazonCloudWatch-notes-app
```

---

## Stage 9: CI/CD with GitHub Actions

**Cost:** $0 on AWS. GitHub: free for public repos, 2,000 free minutes/month for private repos. **You learn:** CI pipelines, OIDC federation (no stored AWS keys), deploying with SSM Run Command.

Three workflows are included:

| File | Runs | Does |
|---|---|---|
| `.github/workflows/ci.yml` | every push and PR | `./gradlew build` on Java 25 (tests use Testcontainers), keeps the jar 3 days |
| `.github/workflows/deploy-ec2.yml` | manually ("Run workflow") | build, upload jar to S3, run `deploy.sh` on the instance via SSM |
| `.github/workflows/publish-ecr.yml` | manually | build the Docker image, push to ECR (Stage 10) |

### 9.1 Push the project to GitHub
Create an empty repository (private is fine), then:
```bash
git init && git add . && git commit -m "notes-app"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```
The **CI** workflow runs on its own. Check the Actions tab.

### 9.2 Let GitHub assume an AWS role with OIDC (no access keys in GitHub)

GitHub gives each workflow run a signed token. AWS trusts GitHub's token issuer and swaps the token for short-lived credentials, but **only** for your repo's `main` branch (see `deploy/iam/github-oidc-trust-policy.json`).

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com

GITHUB_REPO=<you>/<repo>     # for example aaryacdy/aws-notes-app
sed "s#ACCOUNT_ID#$ACCOUNT_ID#g; s#GITHUB_OWNER/GITHUB_REPO#$GITHUB_REPO#g" \
  deploy/iam/github-oidc-trust-policy.json > /tmp/gh-trust.json
sed "s/BUCKET_NAME/$BUCKET/g; s/ACCOUNT_ID/$ACCOUNT_ID/g" \
  deploy/iam/github-deploy-policy.json > /tmp/gh-deploy.json

aws iam create-role --role-name notes-github-deploy --assume-role-policy-document file:///tmp/gh-trust.json
aws iam put-role-policy --role-name notes-github-deploy --policy-name deploy --policy-document file:///tmp/gh-deploy.json
echo arn:aws:iam::$ACCOUNT_ID:role/notes-github-deploy
```

Notice what the deploy policy allows: put objects only under `releases/` in our bucket, and run commands only on instances tagged `App=notes-app`. That is least privilege in practice.

### 9.3 Configure and run
GitHub repo > **Settings** > **Secrets and variables** > **Actions** > **Variables** tab:
- `AWS_DEPLOY_ROLE_ARN` = the ARN printed above
- `S3_BUCKET` = your bucket name

Start the instance if it is stopped, then Actions > **Deploy to EC2** > **Run workflow**. The log shows the output of `deploy.sh` from the instance.

> The deploy workflow is manual on purpose: a push never starts anything on AWS by surprise. When you are confident, add `push: branches: [main]` under `on:` for continuous deployment.

**Teardown:**
```bash
aws iam delete-role-policy --role-name notes-github-deploy --policy-name deploy
aws iam delete-role --role-name notes-github-deploy
aws iam delete-open-id-connect-provider \
  --open-id-connect-provider-arn arn:aws:iam::$ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com
```

---

## Stage 10 (optional): Docker, ECR and ECS Fargate

**Cost:** ~$0.02/hour while a task runs (Fargate 0.25 vCPU / 1 GB + public IPv4), so a **1-hour experiment is about 2 cents**. ECR storage a few cents per month. **You learn:** container registries, task definitions, task vs execution roles, `awsvpc` networking, serverless containers.

We run a single **task** with a public IP in the default VPC. No service, **no load balancer, no NAT**. This is for learning only; production setups add an ALB and private subnets, which cost much more.

The task definition (`deploy/ecs/task-definition.json`) has **two containers**: the app and a PostgreSQL 18 **sidecar**. In Fargate, containers in the same task share `localhost`, so the app reaches the database at `localhost:5432`. `dependsOn` with `HEALTHY` makes the app wait until PostgreSQL is ready. The data disappears when the task stops, which is fine for an experiment.

### 10.1 Repository and image

```bash
aws ecr create-repository --repository-name notes-app --image-scanning-configuration scanOnPush=true \
  --tags Key=Project,Value=notes-app
# Keep only the 3 newest images, so storage stays tiny
aws ecr put-lifecycle-policy --repository-name notes-app --lifecycle-policy-text \
  '{"rules":[{"rulePriority":1,"description":"keep 3","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":3},"action":{"type":"expire"}}]}'

REGISTRY=$ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com
aws ecr get-login-password | docker login --username AWS --password-stdin $REGISTRY
docker build --platform linux/amd64 -t $REGISTRY/notes-app:latest .
docker push $REGISTRY/notes-app:latest
```
(`--platform linux/amd64` matters on Apple Silicon Macs. Or run the **Publish image to ECR** workflow instead.)

### 10.2 Roles, logs, cluster, task definition

- **Execution role:** used by ECS itself to pull the image and write logs.
- **Task role:** used by **your app** inside the container (same idea as the EC2 instance role).

```bash
aws iam create-role --role-name notes-ecs-execution-role \
  --assume-role-policy-document file://deploy/iam/ecs-task-execution-trust-policy.json
aws iam attach-role-policy --role-name notes-ecs-execution-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy

aws iam create-role --role-name notes-ecs-task-role \
  --assume-role-policy-document file://deploy/iam/ecs-task-execution-trust-policy.json
aws iam put-role-policy --role-name notes-ecs-task-role --policy-name app-access \
  --policy-document file:///tmp/ec2-app-policy.json        # created in Stage 4

aws logs create-log-group --log-group-name /notes-app/ecs
aws logs put-retention-policy --log-group-name /notes-app/ecs --retention-in-days 3

aws ecs create-cluster --cluster-name notes          # a cluster is free; you pay for tasks

sed "s/BUCKET_NAME/$BUCKET/g; s/ACCOUNT_ID/$ACCOUNT_ID/g" deploy/ecs/task-definition.json > /tmp/taskdef.json
aws ecs register-task-definition --cli-input-json file:///tmp/taskdef.json
```

### 10.3 Run one task, test it, stop it

```bash
SUBNET=$(aws ec2 describe-subnets --filters Name=vpc-id,Values=$VPC_ID Name=default-for-az,Values=true \
  --query 'Subnets[0].SubnetId' --output text)

TASK_ARN=$(aws ecs run-task --cluster notes --launch-type FARGATE --task-definition notes-app \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$APP_SG],assignPublicIp=ENABLED}" \
  --query 'tasks[0].taskArn' --output text)
aws ecs wait tasks-running --cluster notes --tasks $TASK_ARN

ENI=$(aws ecs describe-tasks --cluster notes --tasks $TASK_ARN \
  --query "tasks[0].attachments[0].details[?name=='networkInterfaceId'].value" --output text)
TASK_IP=$(aws ec2 describe-network-interfaces --network-interface-ids $ENI \
  --query 'NetworkInterfaces[0].Association.PublicIp' --output text)

./scripts/smoke-test.sh http://$TASK_IP:8080     # "host" is now a container id
aws logs tail /notes-app/ecs --since 10m

aws ecs stop-task --cluster notes --task $TASK_ARN     # don't forget!
```

Challenge: drop the sidecar and point the task at RDS instead. Add `"secrets": [{"name": "DB_PASSWORD", "valueFrom": "arn:aws:ssm:us-east-1:<account>:parameter/notes-app/DB_PASSWORD"}]` (plus `DB_URL` and `DB_USERNAME`) to the task definition, give the **execution role** `ssm:GetParameters` on those parameters, and allow the DB security group from the task's security group.

**Teardown:**
```bash
aws ecs delete-cluster --cluster notes
for rev in $(aws ecs list-task-definitions --family-prefix notes-app --query 'taskDefinitionArns[]' --output text); do
  aws ecs deregister-task-definition --task-definition $rev > /dev/null; done
aws ecr delete-repository --repository-name notes-app --force
aws logs delete-log-group --log-group-name /notes-app/ecs
aws iam detach-role-policy --role-name notes-ecs-execution-role --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
aws iam delete-role --role-name notes-ecs-execution-role
aws iam delete-role-policy --role-name notes-ecs-task-role --policy-name app-access
aws iam delete-role --role-name notes-ecs-task-role
```

---

## Stage 11 (optional): Infrastructure as Code with Terraform

**Cost:** the same as the resources it creates. Because you can rebuild everything with one command, it is also the **cheapest way to study**: `apply` at the start of a session, `destroy` at the end. **You learn:** declarative infrastructure, plan/apply/destroy, state, variables, outputs.

`infra/terraform/` builds the same setup as Stages 2 to 6 (plus optional RDS and the GitHub OIDC role) in the default VPC, reusing the IAM JSON and `user-data.sh` from `deploy/`.

**First tear down what you built by hand** (see the final checklist), otherwise names clash.

```bash
# install Terraform: https://developer.hashicorp.com/terraform/install
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars
echo "my_ip_cidr = \"$MY_IP\"" >> terraform.tfvars      # or edit the file

terraform init
terraform plan          # read it: what will be created?
terraform apply         # type "yes"

cd ../..
./scripts/deploy-to-ec2.sh
```

Try: set `create_rds = true`, run `terraform plan` and read the diff, then `apply`. Change `instance_type` to `t4g.micro` and see that Terraform wants to **replace** the instance.

At the end of each session:
```bash
cd infra/terraform && terraform destroy
```

Notes:
- State is in a local `terraform.tfstate` file. Don't delete it while resources exist, and don't commit it (it contains the DB password). Teams store state in S3 with locking.
- `force_destroy = true` on the bucket lets `destroy` delete uploaded files too. That is convenient for learning and dangerous in real life.
- Prefer Java? **AWS CDK** supports Java. Rewriting `main.tf` as a CDK app is a great exercise once you know what each resource does.

---

## Final teardown checklist

Run the teardown blocks of each stage in **reverse order** (10 → 9 → 8 → 7 → 6 → 5 → 4 → 3 → 2), or `terraform destroy` if you used Stage 11. Then check that nothing is left:

```bash
aws ec2 describe-instances --filters Name=instance-state-name,Values=pending,running,stopping,stopped \
  --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output table
aws ec2 describe-volumes --query 'Volumes[].[VolumeId,State,Size]' --output table
aws ec2 describe-addresses --output table                          # Elastic IPs (cost money when idle)
aws ec2 describe-nat-gateways --query 'NatGateways[?State!=`deleted`]' --output table
aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName'
aws rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier'
aws rds describe-db-snapshots --snapshot-type manual --query 'DBSnapshots[].DBSnapshotIdentifier'
aws ecs list-clusters
aws s3 ls
aws resourcegroupstaggingapi get-resources --tag-filters Key=Project,Values=notes-app \
  --query 'ResourceTagMappingList[].ResourceARN'
```

In the console:
- **Billing and Cost Management > Bills**: charges by service and region for this month. Anything unexpected? Look at its region too.
- **Resource Groups & Tag Editor > Tag Editor**: search all regions for `Project=notes-app`.
- **EC2 Global View**: instances, volumes and IPs in every region (in case you clicked into another region by mistake).

When you've finished with AWS completely, also delete your CLI access keys (IAM > Users > your user > Security credentials).

---

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `curl` to port 8080 times out | Security group allows a different IP (your IP changed: update `MY_IP` and the rule), instance is stopped, or the app is not started yet. |
| `deploy.sh: No such file` | User data hasn't finished. Check `/var/log/cloud-init-output.log`. |
| Session Manager says the instance is not connected | The instance profile is missing `AmazonSSMManagedInstanceCore`, or the instance was just started. Wait 2 minutes. |
| Upload returns 503 | `S3_BUCKET` is not set: put the parameter and restart. |
| Upload returns 502 "AWS call failed ... Access Denied" | The role's policy has the wrong bucket name, or the bucket is in another account. |
| App restarts again and again, log says `OutOfMemoryError` or is killed | 1 GB RAM is tight: keep `-Xmx320m`, the swap file from user data, and the PostgreSQL container limit (`--memory 192m`). Or move the DB to RDS. |
| App can't reach RDS (`Connection timed out`) | DB security group must allow 5432 from `notes-app-sg`, and both must be in the same VPC. |
| `password authentication failed` | The DB_PASSWORD parameter doesn't match. Reset with `aws rds modify-db-instance --master-user-password ... --apply-immediately`. |
| GitHub `Not authorized to perform sts:AssumeRoleWithWebIdentity` | Trust policy repo name or branch is wrong, or `permissions: id-token: write` is missing. |
| Fargate task stops at once | Look at `aws ecs describe-tasks ... --query 'tasks[0].stoppedReason'` and the `/notes-app/ecs` log. Often the image is for ARM but the task is x86. |

---

## What to learn next

Each item says what it would cost so you can decide.

- **AWS Lambda + API Gateway** (always-free tier covers learning use; also one of the Free plan credit activities). Try a Spring Cloud Function or a plain Java handler.
- **Auto Scaling group + Application Load Balancer**: the classic highly available setup. Do it in **one sitting** and delete it: the ALB alone is about $0.55/day.
- **Route 53** custom domain: $0.50/month per hosted zone + the domain itself.
- **CloudFront** in front of S3 for static files (generous always-free tier).
- Add a `V2__...sql` **Flyway** migration (for example a `tags` column), deploy it, and watch it apply to RDS.
- **AWS CDK in Java**: rewrite `infra/terraform` as a CDK app.
- **AWS Certified Cloud Practitioner / Solutions Architect Associate** exams: this project covers a large part of their hands-on topics.
