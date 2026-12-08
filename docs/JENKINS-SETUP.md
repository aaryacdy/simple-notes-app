# CI/CD with Jenkins (local, free)

Runs Jenkins on your laptop in Docker and builds this repo from GitHub on every push:
**push → Jenkins notices → checkout → `./gradlew build` (tests with Testcontainers) → test report + jar → Docker image + automatic EC2 deploy (main only).**

The pipeline itself is the `Jenkinsfile` at the repo root. GitHub Actions (`.github/workflows/ci.yml`) does the same job in the cloud; doing both is a good way to learn how the two compare.

## 1. Start Jenkins

Docker Desktop must be running.

```bash
cd jenkins
docker compose up -d --build        # first build takes a few minutes (plugins download)
docker exec notes-jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

Open http://localhost:8080, paste the password, then:

- **Customize Jenkins → Install suggested plugins** (the ones this pipeline needs are already baked in).
- Create your admin user. Keep the Jenkins URL as `http://localhost:8080/`.

> Port 8080 busy? Stop any other Jenkins you started earlier (`docker ps`, then `docker stop <name>`).

## 2. Give Jenkins a GitHub token

GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate:

- Repository access: only `simple-notes-app`
- Permissions: **Contents: Read**, **Metadata: Read**, **Commit statuses: Read and write** (so Jenkins can put ✅/❌ on commits and PRs)

Jenkins → **Manage Jenkins → Credentials → System → Global credentials → Add Credentials**:

| Field | Value |
|---|---|
| Kind | Username with password |
| Username | your GitHub username |
| Password | the token |
| ID | `github-token` |

## 3. Create the pipeline job

**New Item** → name `notes-app` → **Multibranch Pipeline** → OK.

- **Branch Sources → Add source → GitHub**
  - Credentials: `github-token`
  - Repository HTTPS URL: `https://github.com/aaryacdy/simple-notes-app`
  - Click **Validate**
- **Build Configuration**: by Jenkinsfile, path `Jenkinsfile`
- **Scan Multibranch Pipeline Triggers**: tick *Periodically if not otherwise run*, interval **1 minute**
- Save

Jenkins scans the repo, finds `main` and starts the first build. Watch it under **notes-app → main** (the *Pipeline Overview* tab shows the stages).

Every branch and pull request with a Jenkinsfile gets its own build. The `Docker image` and `Deploy to EC2` stages only run on `main`, so set up section 6 before the first `main` build.

## 4. Test the loop

```bash
git checkout -b ci-test
# change something small, e.g. a test name
git commit -am "Try Jenkins" && git push -u origin ci-test
```

Within about a minute Jenkins builds `ci-test`. Open a PR on GitHub and the commit shows Jenkins' status check.
Break a test on purpose once and watch the build go red: that's CI doing its job.

## 5. (Optional) Instant builds with a webhook

Polling is fine for learning. For instant builds GitHub has to reach your laptop, which needs a tunnel:

```bash
brew install ngrok          # sign up at ngrok.com for the free auth token
ngrok http 8080
```

GitHub repo → Settings → Webhooks → Add webhook:

- Payload URL: `https://<your-ngrok-host>/github-webhook/` (keep the trailing slash)
- Content type: `application/json`, event: *Just the push event* (add *Pull requests* too)

Then you can turn the 1-minute polling off. The free ngrok URL changes each time you restart it, so update the webhook when it does.

## 6. Automatic deploy to EC2

Every green build of `main` is deployed by `scripts/ci-deploy.sh`: upload the tested jar to S3 (also kept per commit under `releases/<commit>/`), install it through SSM, smoke test it, and put the previous jar back if it fails. The smoke test creates and deletes one note and one task.

One-time setup:

1. The EC2 instance and bucket exist (`docs/AWS-LEARNING-GUIDE.md` or `infra/terraform`) and the instance is running.
2. IAM → create a user `notes-jenkins` with no console access. Attach `deploy/iam/github-deploy-policy.json` as an inline policy, with `BUCKET_NAME` and `ACCOUNT_ID` replaced. Create an access key.
3. Jenkins → Credentials → add two **Secret text** credentials with the IDs `aws-access-key-id` and `aws-secret-access-key`. Never put the keys in the repo.
4. Rebuild Jenkins so it has the AWS CLI: `cd jenkins && docker compose up -d --build`.
5. On an instance created before `DB_USERNAME` was added to `user-data.sh`, and not using RDS:
   ```bash
   aws ssm put-parameter --region us-east-1 --name /notes-app/DB_USERNAME --type String --value notes
   aws ssm put-parameter --region us-east-1 --name /notes-app/DB_PASSWORD --type SecureString --value notes
   ```
6. The security group must allow port 8050 from the public IP Jenkins runs behind, or the smoke test fails.

A long-lived access key is a compromise for Jenkins on a laptop: delete it when you stop learning. Jenkins on EC2 would use an instance role. A rollback restores the jar only, not database migrations.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `docker: permission denied` / cannot connect to Docker | Docker Desktop not running, or the socket isn't mounted. Check `docker exec notes-jenkins docker ps`. |
| Testcontainers: `Could not find a valid Docker environment` or timeouts connecting to PostgreSQL | Check `TESTCONTAINERS_HOST_OVERRIDE` is set in `jenkins/docker-compose.yml`, then `docker compose up -d` again. |
| `./gradlew: Permission denied` | `git update-index --chmod=+x gradlew`, commit, push. |
| `No such DSL method 'branch'`-type errors or the Docker stage is always skipped | You created a plain *Pipeline* job; use a *Multibranch Pipeline*. |
| First build is slow | Gradle downloads everything once; the `gradle_cache` volume keeps it for later builds. |

## Stop / clean up

```bash
cd jenkins
docker compose down        # stop, keep jobs and history
docker compose down -v     # stop and delete everything (jobs, credentials, caches)
```
