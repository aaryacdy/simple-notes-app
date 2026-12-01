# notes-app: a tiny Spring Boot app for learning AWS cheaply

A small **Spring Boot 4 + Hibernate 7 / JPA** REST API on **Java 25** and **PostgreSQL 18**, built with **Gradle (Kotlin DSL)**. It manages notes with optional file attachments and is designed to be deployed to AWS step by step, while spending as little of your AWS credit as possible.

The app always uses PostgreSQL (schema managed by **Flyway**). Its defaults point at `localhost:5432/notes`, which is where docker compose (laptop) and `user-data.sh` (EC2) start a PostgreSQL container, so it runs with no extra config. Every AWS piece is switched on with an environment variable, so you can add one service at a time:

| You add on AWS | You set | The app then uses |
|---|---|---|
| EC2 only | nothing | PostgreSQL in a Docker container on the same instance |
| S3 bucket | `S3_BUCKET` | S3 for file uploads, pre-signed download links |
| RDS PostgreSQL | `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | PostgreSQL through Hibernate |
| Parameter Store | parameters under `/notes-app/` | the same variables, loaded at start-up on EC2 |

👉 **Start here: [docs/AWS-LEARNING-GUIDE.md](docs/AWS-LEARNING-GUIDE.md)**, a stage-by-stage guide with the cost of each stage and how to tear it down.

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/` | **Web page**: list, add, edit, delete notes, attach and download files |
| GET | `/api/info` | Where am I running? Host, database, bucket, heap, uptime |
| GET | `/actuator/health` | Health check (includes the database) |
| GET | `/api/notes?page=0&size=20` | List notes (paged) |
| GET | `/api/notes/{id}` | Get one note |
| POST | `/api/notes` | Create `{"title":"...","content":"..."}` |
| PUT | `/api/notes/{id}` | Update |
| DELETE | `/api/notes/{id}` | Delete (also deletes its S3 file) |
| POST | `/api/notes/{id}/attachment` | Upload a file (multipart field `file`) to S3 |
| GET | `/api/notes/{id}/attachment` | Get a pre-signed S3 download URL (valid 10 min) |

Errors are returned as RFC 7807 `application/problem+json`.

### Web page

Open `http://localhost:8050/` (or your EC2 address). It is plain **HTML, CSS and JavaScript** in `src/main/resources/static/` (`index.html`, `app.css`, `app.js`), served by the same Spring Boot app. There is no Node.js and no build step, so it ships inside the jar and costs nothing extra on AWS. The header shows the host, database and S3 bucket the app is using, so you can see each AWS stage in the browser. `app.js` only uses `fetch()` against the API above, so it is also a good place to read how the API is called.

## Run it on your laptop

```bash
./gradlew build                 # compile + tests (Testcontainers starts PostgreSQL 18)

# Option 1: PostgreSQL in Docker, app from Gradle or your IDE
docker compose up -d db
./gradlew bootRun
./scripts/smoke-test.sh http://localhost:8050

# Option 2: everything in containers
docker compose up --build
docker compose down -v

# Option 3: throw-away PostgreSQL started by Testcontainers, no compose
./gradlew bootTestRun
```

Requirements: JDK 25 and Docker. Gradle itself comes with the wrapper (`./gradlew`).

### Versions

| | Version |
|---|---|
| Java | 25 (LTS) |
| Spring Boot | 4.2.0 (Spring Framework 7.1, Hibernate 7.4, Jackson 3) |
| Gradle | 9.9.3 (wrapper, Kotlin DSL) |
| PostgreSQL | 18 (Docker, RDS) with Flyway 12 |
| AWS SDK for Java | 2.59 |
| Testcontainers | 2.0 |
| Terraform | 1.14+ with AWS provider 6.74 |

## Configuration (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8050` | HTTP port |
| `DB_URL` | `jdbc:postgresql://localhost:5432/notes` | JDBC URL of the database |
| `DB_USERNAME` / `DB_PASSWORD` | `notes` / `notes` | Database login |
| `DB_POOL_SIZE` | `5` | Hikari pool size (keep small on micro DBs) |
| `S3_BUCKET` | empty (uploads off) | Bucket for attachments |
| `AWS_REGION` | `us-east-1` | Region for S3 |
| `S3_PRESIGN_MINUTES` | `10` | Lifetime of download links |
| `MAX_UPLOAD_SIZE` | `5MB` | Upload limit |
| `APP_LOG_LEVEL` | `INFO` | Log level for `com.example.notes` |
| `LOGGING_LEVEL_ORG_HIBERNATE_SQL` | (unset) | Set to `DEBUG` to see the SQL Hibernate runs |

There are **no AWS access keys** in the app. The AWS SDK uses the default credentials chain: the EC2 instance role, the ECS task role, or `~/.aws` on your laptop.

## CI/CD with Jenkins (local)

`jenkins/` holds a Docker setup for a local Jenkins that builds this repo from GitHub using the root `Jenkinsfile`:

```bash
cd jenkins && docker compose up -d --build   # then open http://localhost:8080
```

Step-by-step (GitHub token, multibranch job, webhook): [docs/JENKINS-SETUP.md](docs/JENKINS-SETUP.md).

## Project layout

```
src/                         Spring Boot app (notes, storage, web packages)
src/main/resources/db/migration   Flyway SQL migrations
src/main/resources/static    Web page (HTML + CSS + vanilla JS, no build step)
build.gradle.kts, gradlew    Gradle build (Kotlin DSL) and wrapper
Dockerfile                   Multi-stage build, small JRE runtime, non-root
docker-compose.yml           App + PostgreSQL 18 for local work
deploy/ec2/user-data.sh      Bootstraps Amazon Linux 2023 (Java 25, Docker + PostgreSQL, systemd, swap)
deploy/iam/*.json            IAM policies (least privilege) used in the guide
deploy/cloudwatch/           CloudWatch agent config (app logs, 3-day retention)
deploy/ecs/                  Fargate task definition (app + PostgreSQL sidecar)
scripts/                     deploy-to-ec2.sh and smoke-test.sh
.github/workflows/           CI, deploy to EC2 over SSM, publish image to ECR (OIDC, no keys)
infra/terraform/             The whole setup as code (optional final stage)
docs/AWS-LEARNING-GUIDE.md   The step-by-step guide
```
