# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A small notes REST API with optional S3 attachments (Java 25, Spring Boot 4.2, Hibernate 7, PostgreSQL 18, Gradle Kotlin DSL). It exists to **learn AWS cheaply**: `docs/AWS-LEARNING-GUIDE.md` deploys it stage by stage on a limited Free plan credit.

Keep it cheap by design: default VPC, no NAT gateway, load balancer or interface VPC endpoints, smallest instance sizes, short log retention, and manual-only (`workflow_dispatch`) GitHub deploy workflows. The exception is Jenkins, which deploys every green `main` build (`scripts/ci-deploy.sh`).

## Commands

JDK 25 and Docker are required.

```bash
./gradlew build                     # compile + all tests (Testcontainers needs Docker running)
./gradlew test --tests 'com.example.notes.NoteApiTest'             # one test class
./gradlew test --tests 'com.example.notes.NoteApiTest.crudFlow'    # one test method
./gradlew bootJar                   # -> build/libs/notes-app.jar (the name deploy scripts expect)

docker compose up -d db && ./gradlew bootRun     # app on :8050, database in Docker
docker compose up --build                        # app + database in containers
./gradlew bootTestRun                            # app with a throw-away Testcontainers database
./scripts/smoke-test.sh http://localhost:8050
./scripts/deploy-to-ec2.sh                       # builds, uploads to S3 and restarts a real EC2 instance via SSM
```

No linter or formatter is configured. `javac` runs with `-Xlint:deprecation` and `-Xlint:unchecked`.

**Database login:** `application.yml` and `docker-compose.yml` default to a personal local account (`aaryachaudhary`/`localdev`), while the README, `.env.example` and the EC2/ECS databases use `notes`/`notes`. `user-data.sh` sets `DB_USERNAME`/`DB_PASSWORD` for this; the ECS task definition may still need them. Gradle does not read `.env`.

**Browser tests** (`e2e/`, Playwright, needs Node only for testing): start the app, then `cd e2e && npm ci && npx playwright install chromium && BASE_URL=http://localhost:8050 npm test`. They cover the splash, notes, tasks and attachments (attachment tests skip unless uploads are enabled). For uploads without AWS: `docker compose --profile s3 up -d s3mock`, then run the app with `S3_ENDPOINT=http://localhost:9090 S3_BUCKET=notes-local AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local`. `scripts/smoke-test.sh <url>` checks every page and the API of a running app. CI runs both (`ci.yml` job `e2e`).

## Architecture

**One jar, no frontend build.** The web page in `src/main/resources/static` is plain HTML/CSS/JS that calls the REST API with `fetch()`. Lists use Spring Data's `VIA_DTO` page serialization (`NotesApplication`), so `app.js` reads `data.content` and `data.page.{number,totalPages,totalElements}`.

**Request path:** `NoteController` → `NoteService` (class-level `@Transactional`) → `NoteRepository`. Entities do not leave the service; it returns the records in `NoteDtos`. `update` and `attach` rely on JPA dirty checking, with no explicit `save`. `ApiExceptionHandler` turns exceptions into `application/problem+json`, and the web page shows `detail` as is.

**Optional S3:** `StorageConfig` picks the `FileStorage` implementation at start-up. A blank `app.s3.bucket` gives `DisabledFileStorage` (upload and download return 503; delete does nothing); otherwise `S3FileStorage`. Downloads are pre-signed URLs, so the bucket stays private. There are no AWS keys in code or config; the SDK default credentials chain is used. S3 calls run inside the database transaction, so a later rollback does not undo them.

**Schema:** Flyway owns it and Hibernate runs with `ddl-auto: validate`. A schema change needs a new `V<n>__*.sql` in `src/main/resources/db/migration` plus the matching entity change. Never edit an applied migration.

**Tests:** `NoteApiTest` runs the full context through MockMvc against real PostgreSQL (`TestcontainersConfig`, `@ServiceConnection`) with S3 disabled, so no AWS account is needed. `S3FileStorage` has no test coverage.

## Deployment wiring

Changes here usually span several files.

- **Configuration:** every setting is an environment variable with a default in `application.yml`. On EC2, `start.sh` (written by `deploy/ec2/user-data.sh`) exports each SSM parameter under `/notes-app/` as the variable named by its last path segment.
- **Release flow:** jar → `s3://<bucket>/releases/notes-app.jar` → SSM Run Command → `/opt/notes-app/deploy.sh`, which restarts the service and waits for `/actuator/health`. Both `scripts/deploy-to-ec2.sh` and `deploy-ec2.yml` do this and find the instance by the tag `App=notes-app`, which the IAM deploy policy also requires.
- **`user-data.sh` runs only on first boot.** `start.sh`, `deploy.sh` and the systemd unit are heredocs inside it, so editing it does not update a running instance.
- **Terraform** (`infra/terraform`) reads `deploy/iam/*.json` and `user-data.sh` directly and replaces the literal placeholders `BUCKET_NAME`, `ACCOUNT_ID` and `GITHUB_OWNER/GITHUB_REPO`. The guide's `sed` commands use the same placeholders. State is local and holds the database password.
- The guide covers the manual CLI path for the same resources as Terraform. Keep the guide, Terraform and `deploy/` consistent, and don't run both paths at once in one account because names clash.
- `us-east-1` is hard-coded in the IAM policies, workflows, ECS task definition and `user-data.sh`.
