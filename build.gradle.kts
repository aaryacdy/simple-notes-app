plugins {
    java
    id("org.springframework.boot") version "4.2.0"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "com.example"
version = "1.0.0"
description = "Tiny Spring Boot + JPA notes API built for learning AWS cheaply"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(25) // current Java LTS
    }
}

repositories {
    mavenCentral()
}

extra["awsSdkVersion"] = "2.59.0"

dependencyManagement {
    imports {
        mavenBom("software.amazon.awssdk:bom:${property("awsSdkVersion")}")
    }
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-actuator")

    // PostgreSQL + Flyway: the schema lives in src/main/resources/db/migration
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")

    // AWS SDK v2, S3 only. Credentials come from the default chain
    // (EC2 instance role, ECS task role, env vars or ~/.aws/credentials).
    implementation("software.amazon.awssdk:s3") {
        exclude(group = "software.amazon.awssdk", module = "netty-nio-client") // async client only
    }

    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-data-jpa-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<Test> {
    useJUnitPlatform()
    // Mockito attaches itself as an agent; declaring it avoids JDK warnings
    jvmArgs("-XX:+EnableDynamicAgentLoading", "--enable-native-access=ALL-UNNAMED")
}

// One predictable file name for the deploy scripts: build/libs/notes-app.jar
tasks.bootJar {
    archiveFileName = "notes-app.jar"
}

tasks.jar {
    enabled = false // skip the "-plain" jar, we only ship the bootJar
}

// Adds name/version/build time to /actuator/info
springBoot {
    buildInfo()
}

tasks.withType<JavaCompile> {
    options.compilerArgs.addAll(listOf("-Xlint:deprecation", "-Xlint:unchecked"))
}
