package com.example.notes.storage;

import java.io.InputStream;

/** Abstraction over object storage so the app also runs without S3. */
public interface FileStorage {

    void put(String key, String contentType, long size, InputStream content);

    void delete(String key);

    String presignedGetUrl(String key);

    int presignMinutes();
}
