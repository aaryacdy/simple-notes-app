// Front end for the tasks API (/api/tasks). Same structure as app.js: helpers, loading, rendering, actions.

const PAGE_SIZE = 10;
const NEXT = { TODO: "IN_PROGRESS", IN_PROGRESS: "DONE", DONE: "TODO" };
const LABEL = { TODO: "To do", IN_PROGRESS: "In progress", DONE: "Done", LOW: "Low", MEDIUM: "Medium", HIGH: "High" };

let page = 0;
let filter = "";

const $ = (id) => document.getElementById(id);

async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const problem = await response.json();
      detail = problem.detail || problem.title || detail;
    } catch (ignored) { /* body was not JSON */ }
    throw new Error(detail);
  }
  return response.status === 204 ? null : response.json();
}

function showMessage(text, isError = false) {
  const box = $("message");
  box.textContent = text;
  box.className = "message " + (isError ? "error" : "ok");
  box.hidden = false;
  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => (box.hidden = true), isError ? 8000 : 3000);
}

function isOverdue(task) {
  return task.dueDate && task.status !== "DONE" && task.dueDate < new Date().toLocaleDateString("sv");
}

async function loadTasks() {
  try {
    const query = `page=${page}&size=${PAGE_SIZE}&sort=id,desc` + (filter ? `&status=${filter}` : "");
    const data = await api(`/api/tasks?${query}`);
    renderTasks(data.content);
    const { number, totalPages, totalElements } = data.page;
    $("count").textContent = `(${totalElements})`;
    $("page-label").textContent = totalPages > 1 ? `Page ${number + 1} of ${totalPages}` : "";
    $("prev").disabled = number === 0;
    $("next").disabled = number + 1 >= totalPages;
    $("empty").hidden = totalElements > 0;
  } catch (e) {
    showMessage("Could not load tasks: " + e.message, true);
  }
}

function renderTasks(tasks) {
  const list = $("tasks");
  list.replaceChildren();
  const template = $("task-template");

  for (const task of tasks) {
    const item = template.content.firstElementChild.cloneNode(true);
    item.classList.add("p-" + task.priority);
    item.classList.toggle("is-done", task.status === "DONE");
    item.querySelector(".note-title").textContent = task.title;
    item.querySelector(".note-content").textContent = task.description || "";
    const time = item.querySelector(".note-time");
    time.textContent = new Date(task.updatedAt).toLocaleString();
    time.dateTime = task.updatedAt;

    const status = item.querySelector(".b-status");
    status.textContent = LABEL[task.status];
    status.classList.add("s-" + task.status);
    item.querySelector(".b-priority").textContent = LABEL[task.priority] + " priority";

    if (task.dueDate) {
      const due = item.querySelector(".b-due");
      due.hidden = false;
      due.textContent = "Due " + task.dueDate + (isOverdue(task) ? " · overdue" : "");
      due.classList.toggle("overdue", !!isOverdue(task));
    }

    const advance = item.querySelector(".advance");
    advance.textContent = "→ " + LABEL[NEXT[task.status]];
    advance.addEventListener("click", () => changeStatus(task, NEXT[task.status]));
    item.querySelector(".edit").addEventListener("click", () => startEdit(task));
    item.querySelector(".delete").addEventListener("click", () => deleteTask(task));
    list.appendChild(item);
  }
}

function startEdit(task) {
  $("task-id").value = task.id;
  $("title").value = task.title;
  $("description").value = task.description || "";
  $("status").value = task.status;
  $("priority").value = task.priority;
  $("dueDate").value = task.dueDate || "";
  $("form-title").textContent = "Edit task";
  $("save-btn").textContent = "Save changes";
  $("cancel-btn").hidden = false;
  $("title").focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetForm() {
  $("task-form").reset();
  $("task-id").value = "";
  $("form-title").textContent = "New task";
  $("save-btn").textContent = "Add task";
  $("cancel-btn").hidden = true;
}

async function saveTask(event) {
  event.preventDefault();
  const id = $("task-id").value;
  const body = JSON.stringify({
    title: $("title").value.trim(),
    description: $("description").value,
    status: $("status").value,
    priority: $("priority").value,
    dueDate: $("dueDate").value || null,
  });
  const options = { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body };
  $("save-btn").disabled = true;
  try {
    await api(id ? `/api/tasks/${id}` : "/api/tasks", options);
    showMessage(id ? "Task updated" : "Task added");
    resetForm();
    if (!id) page = 0;
    await loadTasks();
  } catch (e) {
    showMessage("Could not save: " + e.message, true);
  } finally {
    $("save-btn").disabled = false;
  }
}

async function changeStatus(task, status) {
  try {
    await api(`/api/tasks/${task.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await loadTasks();
  } catch (e) {
    showMessage("Could not update status: " + e.message, true);
  }
}

async function deleteTask(task) {
  if (!confirm(`Delete "${task.title}"?`)) return;
  try {
    await api(`/api/tasks/${task.id}`, { method: "DELETE" });
    showMessage("Task deleted");
    if ($("task-id").value === String(task.id)) resetForm();
    await loadTasks();
  } catch (e) {
    showMessage("Could not delete: " + e.message, true);
  }
}

$("task-form").addEventListener("submit", saveTask);
$("cancel-btn").addEventListener("click", resetForm);
$("prev").addEventListener("click", () => { page--; loadTasks(); });
$("next").addEventListener("click", () => { page++; loadTasks(); });
$("tabs").addEventListener("click", (e) => {
  const tab = e.target.closest("button[data-status]");
  if (!tab) return;
  filter = tab.dataset.status;
  page = 0;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b === tab));
  loadTasks();
});

loadTasks();
