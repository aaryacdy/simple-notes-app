package com.example.notes.note;

import com.example.notes.note.NoteDtos.AttachmentUrl;
import com.example.notes.note.NoteDtos.NoteRequest;
import com.example.notes.note.NoteDtos.NoteResponse;
import com.example.notes.storage.FileStorage;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.UUID;

@Service
@Transactional
public class NoteService {

    private final NoteRepository repository;
    private final FileStorage storage;

    public NoteService(NoteRepository repository, FileStorage storage) {
        this.repository = repository;
        this.storage = storage;
    }

    @Transactional(readOnly = true)
    public Page<NoteResponse> list(Pageable pageable) {
        return repository.findAll(pageable).map(NoteResponse::from);
    }

    @Transactional(readOnly = true)
    public NoteResponse get(Long id) {
        return NoteResponse.from(find(id));
    }

    public NoteResponse create(NoteRequest request) {
        return NoteResponse.from(repository.save(new Note(request.title(), request.content())));
    }

    public NoteResponse update(Long id, NoteRequest request) {
        Note note = find(id);
        note.update(request.title(), request.content());
        return NoteResponse.from(note);
    }

    public void delete(Long id) {
        Note note = find(id);
        if (note.getAttachmentKey() != null) {
            storage.delete(note.getAttachmentKey());
        }
        repository.delete(note);
    }

    public NoteResponse attach(Long id, MultipartFile file) throws IOException {
        Note note = find(id);
        String original = file.getOriginalFilename() == null ? "file" : file.getOriginalFilename();
        String safeName = original.replaceAll("[^A-Za-z0-9._-]", "_");
        String key = "notes/" + id + "/" + UUID.randomUUID() + "-" + safeName;

        storage.put(key, file.getContentType(), file.getSize(), file.getInputStream());
        if (note.getAttachmentKey() != null) {
            storage.delete(note.getAttachmentKey());
        }
        note.attach(key, original);
        return NoteResponse.from(note);
    }

    @Transactional(readOnly = true)
    public AttachmentUrl attachmentUrl(Long id) {
        Note note = find(id);
        if (note.getAttachmentKey() == null) {
            throw NoteNotFoundException.noAttachment(id);
        }
        return new AttachmentUrl(note.getAttachmentName(), storage.presignedGetUrl(note.getAttachmentKey()),
                storage.presignMinutes());
    }

    private Note find(Long id) {
        return repository.findById(id).orElseThrow(() -> new NoteNotFoundException(id));
    }
}
