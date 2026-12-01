package com.example.notes.note;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class NoteDtos {

    private NoteDtos() {
    }

    public record NoteRequest(
            @NotBlank @Size(max = 200) String title,
            @Size(max = 5000) String content) {
    }

    public record NoteResponse(
            Long id,
            String title,
            String content,
            String attachmentName,
            boolean hasAttachment,
            Instant createdAt,
            Instant updatedAt) {

        public static NoteResponse from(Note n) {
            return new NoteResponse(n.getId(), n.getTitle(), n.getContent(), n.getAttachmentName(),
                    n.getAttachmentKey() != null, n.getCreatedAt(), n.getUpdatedAt());
        }
    }

    public record AttachmentUrl(String fileName, String url, int expiresInMinutes) {
    }
}
