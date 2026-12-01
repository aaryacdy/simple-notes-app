package com.example.notes;

import org.springframework.boot.SpringApplication;

/**
 * Run the app locally with a throw-away PostgreSQL container, no docker compose needed:
 *   ./gradlew bootTestRun
 */
public class LocalDevApplication {

    public static void main(String[] args) {
        SpringApplication.from(NotesApplication::main).with(TestcontainersConfig.class).run(args);
    }
}
