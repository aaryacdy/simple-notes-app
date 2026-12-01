#!/usr/bin/env bash
# Build the jar on your laptop, upload it to S3, and tell the EC2 instance to install it.
# Usage: ./scripts/deploy-to-ec2.sh            (bucket and instance are looked up for you)
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${AWS_REGION:-us-east-1}"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
BUCKET="${BUCKET:-notes-app-$ACCOUNT_ID}"

INSTANCE_ID=$(aws ec2 describe-instances --region "$REGION" \
  --filters "Name=tag:App,Values=notes-app" "Name=instance-state-name,Values=running" \
  --query 'Reservations[0].Instances[0].InstanceId' --output text)
[ "$INSTANCE_ID" = "None" ] && { echo "No running instance tagged App=notes-app"; exit 1; }

echo "==> Building"
./gradlew -q bootJar
echo "==> Uploading jar to s3://$BUCKET/releases/"
aws s3 cp build/libs/notes-app.jar "s3://$BUCKET/releases/notes-app.jar" --region "$REGION"

echo "==> Running deploy.sh on $INSTANCE_ID"
CMD_ID=$(aws ssm send-command --region "$REGION" --instance-ids "$INSTANCE_ID" \
  --document-name AWS-RunShellScript \
  --parameters "{\"commands\":[\"sudo /opt/notes-app/deploy.sh $BUCKET\"]}" \
  --query 'Command.CommandId' --output text)
aws ssm wait command-executed --region "$REGION" --command-id "$CMD_ID" --instance-id "$INSTANCE_ID" || true
aws ssm get-command-invocation --region "$REGION" --command-id "$CMD_ID" --instance-id "$INSTANCE_ID" \
  --query '[Status, StandardOutputContent, StandardErrorContent]' --output text

DNS=$(aws ec2 describe-instances --region "$REGION" --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].PublicDnsName' --output text)
echo "==> Try: curl http://$DNS:8080/"
