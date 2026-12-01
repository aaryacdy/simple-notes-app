package com.example.notes.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.net.InetAddress;
import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A small "where am I running?" endpoint. Handy when you move the app from your laptop
 * to EC2, then to ECS, and want to see which host, database and bucket it is using.
 * The web page at / shows it in its header.
 */
@RestController
public class InfoController {

    private static final Instant STARTED = Instant.now();

    private final DataSource dataSource;
    private final String bucket;

    public InfoController(DataSource dataSource, @Value("${app.s3.bucket:}") String bucket) {
        this.dataSource = dataSource;
        this.bucket = bucket;
    }

    @GetMapping("/api/info")
    public Map<String, Object> info() throws Exception {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("app", "notes-app");
        info.put("host", InetAddress.getLocalHost().getHostName());
        try (Connection c = dataSource.getConnection()) {
            info.put("database", c.getMetaData().getDatabaseProductName() + " "
                    + c.getMetaData().getDatabaseProductVersion());
        }
        info.put("s3Bucket", bucket.isBlank() ? "(uploads disabled)" : bucket);
        info.put("uploadsEnabled", !bucket.isBlank());
        info.put("javaVersion", System.getProperty("java.version"));
        info.put("maxHeapMb", Runtime.getRuntime().maxMemory() / 1024 / 1024);
        info.put("uptime", Duration.between(STARTED, Instant.now()).withNanos(0).toString());
        info.put("try", new String[]{"GET /", "GET /api/notes", "POST /api/notes", "GET /actuator/health"});
        return info;
    }
}
