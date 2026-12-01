package com.example.notes.note;

public class NoteNotFoundException extends RuntimeException {
    public NoteNotFoundException(Long id) {
        super("Note " + id + " not found");
    }

    private NoteNotFoundException(String message) {
        super(message);
    }

    public static NoteNotFoundException noAttachment(Long id) {
        return new NoteNotFoundException("Note " + id + " has no attachment");
    }
}
