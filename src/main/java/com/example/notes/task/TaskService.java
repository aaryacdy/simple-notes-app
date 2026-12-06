package com.example.notes.task;

import com.example.notes.task.TaskDtos.StatusRequest;
import com.example.notes.task.TaskDtos.TaskRequest;
import com.example.notes.task.TaskDtos.TaskResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class TaskService {

    private final TaskRepository repository;

    public TaskService(TaskRepository repository) {
        this.repository = repository;
    }

    /** @param status optional filter; null returns every task */
    @Transactional(readOnly = true)
    public Page<TaskResponse> list(TaskStatus status, Pageable pageable) {
        Page<Task> tasks = status == null ? repository.findAll(pageable) : repository.findByStatus(status, pageable);
        return tasks.map(TaskResponse::from);
    }

    @Transactional(readOnly = true)
    public TaskResponse get(Long id) {
        return TaskResponse.from(find(id));
    }

    public TaskResponse create(TaskRequest r) {
        return TaskResponse.from(repository.save(
                new Task(r.title(), r.description(), r.status(), r.priority(), r.dueDate())));
    }

    public TaskResponse update(Long id, TaskRequest r) {
        Task task = find(id);
        task.update(r.title(), r.description(), r.status(), r.priority(), r.dueDate());
        return TaskResponse.from(task);
    }

    public TaskResponse changeStatus(Long id, StatusRequest r) {
        Task task = find(id);
        task.changeStatus(r.status());
        return TaskResponse.from(task);
    }

    public void delete(Long id) {
        repository.delete(find(id));
    }

    private Task find(Long id) {
        return repository.findById(id).orElseThrow(() -> new TaskNotFoundException(id));
    }
}
