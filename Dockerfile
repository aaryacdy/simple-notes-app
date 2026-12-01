# Images come from Amazon ECR Public (a mirror of the Docker Official Images):
# no Docker Hub rate limits, and pulls from inside AWS stay on AWS's network.

# ---- Stage 1: build the jar with the Gradle wrapper ----
FROM public.ecr.aws/docker/library/eclipse-temurin:25-jdk AS build
WORKDIR /src
# Copy the build files first so dependency downloads are cached between builds.
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY gradle ./gradle
RUN ./gradlew --no-daemon -q dependencies > /dev/null
COPY src ./src
RUN ./gradlew --no-daemon -q bootJar \
 && java -Djarmode=tools -jar build/libs/notes-app.jar extract --layers --launcher --destination /extracted

# ---- Stage 2: small runtime image (JRE only, non-root) ----
FROM public.ecr.aws/docker/library/eclipse-temurin:25-jre-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
# Layers change at different rates: dependencies rarely, your code often.
COPY --from=build /extracted/dependencies/ ./
COPY --from=build /extracted/spring-boot-loader/ ./
COPY --from=build /extracted/snapshot-dependencies/ ./
COPY --from=build /extracted/application/ ./
USER app

# Keep the JVM inside the container's memory limit (important on small Fargate tasks).
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC -Xss512k"
EXPOSE 8050
HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
  CMD wget -qO- http://localhost:8050/actuator/health || exit 1
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS org.springframework.boot.loader.launch.JarLauncher"]
