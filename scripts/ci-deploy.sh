#!/usr/bin/env bash
# Used by the Jenkinsfile: upload the already tested jar, install it on the EC2 instance,
# smoke test it, and put the previous jar back if the new one does not work.
# Usage: ./scripts/ci-deploy.sh [bucket]     (blank bucket means notes-app-<account-id>)
set -euo pipefail
cd "$(dirname "$0")/.."

export AWS_REGION="${AWS_REGION:-us-east-1}"
JAR=build/libs/notes-app.jar
VERSION="${GIT_COMMIT:-$(git rev-parse HEAD)}"
BUCKET="${1:-}"
[ -f "$JAR" ] || { echo "$JAR not found. Build it first."; exit 1; }
[ -n "$BUCKET" ] || BUCKET="notes-app-$(aws sts get-caller-identity --query Account --output text)"
# The name ends up in a command that runs as root on the instance.
case "$BUCKET" in *[!a-z0-9.-]*) echo "Invalid bucket name"; exit 1 ;; esac

INSTANCE_ID=$(aws ec2 describe-instances \
  --filters Name=tag:App,Values=notes-app Name=instance-state-name,Values=running \
  --query 'Reservations[0].Instances[0].InstanceId' --output text)
[ "$INSTANCE_ID" != "None" ] || { echo "No running instance tagged App=notes-app. Start it first."; exit 1; }

# Runs one shell command on the instance, prints its output and fails if it failed.
# (`aws ssm wait` gives up after 100 seconds, which is shorter than a slow start, so poll here.)
run_remote() {
  local id status=Pending
  id=$(aws ssm send-command --instance-ids "$INSTANCE_ID" --document-name AWS-RunShellScript \
    --parameters "{\"commands\":[\"$1\"]}" --query 'Command.CommandId' --output text)
  for _ in $(seq 1 60); do
    sleep "${POLL_SECONDS:-5}"
    status=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$INSTANCE_ID" \
      --query Status --output text 2>/dev/null || echo Pending)
    case "$status" in Pending|InProgress|Delayed) ;; *) break ;; esac
  done
  aws ssm get-command-invocation --command-id "$id" --instance-id "$INSTANCE_ID" \
    --query '[StandardOutputContent, StandardErrorContent]' --output text || true
  echo "Remote command status: $status"
  [ "$status" = Success ]
}

rollback() {
  echo "==> Rolling back to the previous jar"
  run_remote 'cd /opt/notes-app && test -f app.jar.prev && cp -p app.jar.prev app.jar && systemctl restart notes-app && curl -sf --retry 60 --retry-delay 2 --retry-connrefused http://localhost:8050/actuator/health' \
    || echo "ROLLBACK FAILED: check the instance by hand."
}

echo "==> Uploading $VERSION to s3://$BUCKET/releases/"
aws s3 cp "$JAR" "s3://$BUCKET/releases/$VERSION/notes-app.jar"   # history, one per commit
aws s3 cp "$JAR" "s3://$BUCKET/releases/notes-app.jar"            # what deploy.sh installs

echo "==> Installing on $INSTANCE_ID"
if ! run_remote "cd /opt/notes-app && { test ! -f app.jar || cp -p app.jar app.jar.prev; } && ./deploy.sh $BUCKET"; then
  rollback
  exit 1
fi

HOST=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].PublicDnsName' --output text)
URL="http://$HOST:8050"
echo "==> Smoke testing $URL"
# Unreachable is a network problem, not a bad release, so it does not roll back.
if ! curl -sf --max-time 10 "$URL/actuator/health" >/dev/null; then
  echo "The app is healthy on the instance but Jenkins cannot reach $URL."
  echo "Check that the security group allows port 8050 from your current public IP."
  exit 1
fi
if ! ./scripts/smoke-test.sh "$URL"; then
  rollback
  exit 1
fi
echo "==> Deployed $VERSION: $URL"
