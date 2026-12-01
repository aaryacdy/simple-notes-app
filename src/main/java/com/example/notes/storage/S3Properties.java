package com.example.notes.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.s3")
public record S3Properties(String bucket, String region, int presignMinutes) {

    public boolean enabled() {
        return bucket != null && !bucket.isBlank();
    }
}
