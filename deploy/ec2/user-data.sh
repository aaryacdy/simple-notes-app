#!/bin/bash
# EC2 "user data": runs ONCE as root the first time the instance boots.
# Amazon Linux 2023. It installs Java 25 + Docker + the CloudWatch agent, starts a small
# PostgreSQL 18 container on the instance (the "self-managed database" you replace with RDS later)
# and prepares a systemd service for the app.
# It does NOT download the app: you do that with deploy.sh (by hand or from GitHub Actions).
set -euxo pipefail

dnf install -y java-25-amazon-corretto-headless amazon-cloudwatch-agent docker
systemctl enable --now docker

# PostgreSQL 18 in Docker, reachable only from this machine (127.0.0.1), data kept on the EBS disk.
# Credentials match the app's defaults. It uses ~50 MB of RAM and costs nothing extra.
docker run -d --name notes-db --restart unless-stopped \
  -e POSTGRES_DB=notes -e POSTGRES_USER=notes -e POSTGRES_PASSWORD=notes \
  -p 127.0.0.1:5432:5432 -v /var/lib/notes-pg:/var/lib/postgresql \
  --memory 192m \
  public.ecr.aws/docker/library/postgres:18-alpine

useradd --system --home /opt/notes-app --shell /sbin/nologin notes || true
mkdir -p /opt/notes-app /var/log/notes-app
chown -R notes:notes /opt/notes-app /var/log/notes-app

# Settings that are not secret. Secrets come from SSM Parameter Store at start-up (see start.sh).
cat > /etc/notes-app.env <<'ENV'
AWS_REGION=us-east-1
SSM_PREFIX=/notes-app
DB_USERNAME=notes
DB_PASSWORD=notes
JAVA_OPTS=-Xms128m -Xmx320m -XX:+UseSerialGC -Xss512k
ENV

cat > /opt/notes-app/start.sh <<'SH'
#!/bin/bash
# Loads every parameter under $SSM_PREFIX (e.g. /notes-app/DB_URL) as an environment variable,
# then starts the app. If Parameter Store is empty, the app uses the local PostgreSQL container.
set -euo pipefail
if params=$(aws ssm get-parameters-by-path --region "$AWS_REGION" --path "$SSM_PREFIX" \
      --with-decryption --query 'Parameters[].[Name,Value]' --output text 2>/dev/null); then
  while IFS=$'\t' read -r name value; do
    [ -n "$name" ] && export "${name##*/}=$value"
  done <<< "$params"
else
  echo "Could not read SSM parameters under $SSM_PREFIX (missing IAM permission?). Using defaults."
fi
exec java $JAVA_OPTS -jar /opt/notes-app/app.jar
SH
chmod 755 /opt/notes-app/start.sh

cat > /etc/systemd/system/notes-app.service <<'UNIT'
[Unit]
Description=Notes app (Spring Boot)
After=network-online.target
Wants=network-online.target docker.service
After=docker.service

[Service]
User=notes
EnvironmentFile=/etc/notes-app.env
ExecStart=/opt/notes-app/start.sh
Restart=on-failure
RestartSec=5
SuccessExitStatus=143
StandardOutput=append:/var/log/notes-app/app.log
StandardError=append:/var/log/notes-app/app.log

[Install]
WantedBy=multi-user.target
UNIT

cat > /opt/notes-app/deploy.sh <<'SH'
#!/bin/bash
# Usage: sudo /opt/notes-app/deploy.sh <bucket-name>
# Downloads the latest jar from S3 and restarts the service.
set -euo pipefail
BUCKET="$1"
aws s3 cp "s3://$BUCKET/releases/notes-app.jar" /opt/notes-app/app.jar.new
mv /opt/notes-app/app.jar.new /opt/notes-app/app.jar
chown notes:notes /opt/notes-app/app.jar
systemctl daemon-reload
systemctl enable notes-app
systemctl restart notes-app
for i in $(seq 1 60); do
  if curl -sf http://localhost:8050/actuator/health >/dev/null; then
    echo "Deployed and healthy"; exit 0
  fi
  sleep 2
done
echo "App did not become healthy. Last log lines:"; tail -n 50 /var/log/notes-app/app.log; exit 1
SH
chmod 755 /opt/notes-app/deploy.sh

# 1 GB of RAM is tight for Java + OS. A small swap file avoids out-of-memory kills (EBS cost: ~0 extra).
if [ ! -f /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=1024
  chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile swap swap defaults 0 0' >> /etc/fstab
fi
