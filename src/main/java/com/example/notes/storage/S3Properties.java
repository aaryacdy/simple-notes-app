package com.example.notes.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.s3")
public record S3Properties(String bucket, String region, int presignMinutes, String endpoint) {

    /** True when pointing at an S3-compatible server such as MinIO instead of AWS. */
    public boolean customEndpoint() {
        return endpoint != null && !endpoint.isBlank();
    }

    public boolean enabled() {
        return bucket != null && !bucket.isBlank();
    }
}
