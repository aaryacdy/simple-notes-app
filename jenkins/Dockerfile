# Local Jenkins for this project: JDK 25 (matches the Gradle toolchain) + Docker CLI.
# The Docker CLI talks to your Docker Desktop through the mounted socket, so
# Testcontainers (tests) and `docker build` (image stage) work inside pipelines.
FROM jenkins/jenkins:lts-jdk25

# Docker CLI plus the buildx and compose plugins, copied from the official image (multi-arch).
COPY --from=docker:cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker:cli /usr/local/libexec/docker/cli-plugins /usr/local/libexec/docker/cli-plugins

# AWS CLI v2 for the deploy stage, copied from the official image (multi-arch).
COPY --from=public.ecr.aws/aws-cli/aws-cli:latest /usr/local/aws-cli /usr/local/aws-cli
USER root
RUN ln -s /usr/local/aws-cli/v2/current/bin/aws /usr/local/bin/aws
USER jenkins

# Plugins this project's pipeline needs, installed at image build time.
COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt
