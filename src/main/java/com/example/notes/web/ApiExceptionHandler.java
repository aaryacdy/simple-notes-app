package com.example.notes.web;

import com.example.notes.note.NoteNotFoundException;
import com.example.notes.storage.StorageDisabledException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import software.amazon.awssdk.core.exception.SdkException;

import java.util.stream.Collectors;

/** Returns RFC 7807 "problem+json" errors, with messages the web page can show as they are. */
@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(NoteNotFoundException.class)
    ProblemDetail notFound(NoteNotFoundException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    /** e.g. "title: must not be blank" */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail invalid(MethodArgumentNotValidException e) {
        String detail = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getField() + ": " + f.getDefaultMessage())
                .collect(Collectors.joining(", "));
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail);
    }

    @ExceptionHandler(StorageDisabledException.class)
    ProblemDetail storageDisabled(StorageDisabledException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, e.getMessage());
    }

    /** Usually a missing IAM permission or a wrong bucket name. The log has the details. */
    @ExceptionHandler(SdkException.class)
    ProblemDetail aws(SdkException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_GATEWAY, "AWS call failed: " + e.getMessage());
    }
}
