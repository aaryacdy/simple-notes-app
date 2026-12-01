package com.example.notes.storage;

public class StorageDisabledException extends RuntimeException {
    public StorageDisabledException() {
        super("File uploads are disabled. Set the S3_BUCKET environment variable to enable them.");
    }
}
