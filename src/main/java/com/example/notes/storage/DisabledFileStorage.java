package com.example.notes.storage;

import java.io.InputStream;

/** Used when S3_BUCKET is empty, so the rest of the API works without AWS. */
public class DisabledFileStorage implements FileStorage {

    @Override
    public void put(String key, String contentType, long size, InputStream content) {
        throw new StorageDisabledException();
    }

    @Override
    public void delete(String key) {
        // nothing stored, nothing to delete
    }

    @Override
    public String presignedGetUrl(String key) {
        throw new StorageDisabledException();
    }

    @Override
    public int presignMinutes() {
        return 0;
    }
}
