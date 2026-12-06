// Small vanilla JavaScript front end for the notes API. Everything goes through fetch().
// Read it top to bottom: helpers, loading data, rendering, then event handlers.

const PAGE_SIZE = 10;
let page = 0;
let uploadsEnabled = false;

const $ = (id) => document.getElementById(id);

// ---------- helpers ----------

/** Calls the API and throws an Error with the server's message when the call fails. */
async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const problem = await response.json();           // Spring returns application/problem+json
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

function formatTime(iso) {
  return new Date(iso).toLocaleString();
}

// ---------- loading data ----------

async function loadInfo() {
  try {
    const info = await api("/api/info");
    $("info-host").textContent = info.host;
    $("info-db").textContent = info.database;
    $("info-bucket").textContent = info.s3Bucket;
    $("info-java").textContent = info.javaVersion;
    uploadsEnabled = info.uploadsEnabled;
    $("upload-hint").hidden = uploadsEnabled;
  } catch (e) {
    $("info-host").textContent = "unavailable";
  }
}

async function loadNotes() {
  try {
    const data = await api(`/api/notes?page=${page}&size=${PAGE_SIZE}&sort=id,desc`);
    renderNotes(data.content);
    const { number, totalPages, totalElements } = data.page;
    $("count").textContent = `(${totalElements})`;
    $("page-label").textContent = totalPages > 1 ? `Page ${number + 1} of ${totalPages}` : "";
    $("prev").disabled = number === 0;
    $("next").disabled = number + 1 >= totalPages;
    $("empty").hidden = totalElements > 0;
  } catch (e) {
    showMessage("Could not load notes: " + e.message, true);
  }
}

// ---------- rendering ----------

function renderNotes(notes) {
  const list = $("notes");
  list.replaceChildren();
  const template = $("note-template");

  for (const note of notes) {
    const item = template.content.firstElementChild.cloneNode(true);
    // textContent (not innerHTML) so user text can never inject HTML
    item.querySelector(".note-title").textContent = note.title;
    item.querySelector(".note-content").textContent = note.content || "";
    const time = item.querySelector(".note-time");
    time.textContent = formatTime(note.updatedAt);
    time.dateTime = note.updatedAt;

    if (note.hasAttachment) {
      item.querySelector(".attachment").textContent = "📎 " + note.attachmentName;
      const download = item.querySelector(".download");
      download.hidden = false;
      download.addEventListener("click", () => downloadAttachment(note.id));
    }

    item.querySelector(".edit").addEventListener("click", () => startEdit(note));
    item.querySelector(".delete").addEventListener("click", () => deleteNote(note));

    const fileInput = item.querySelector(".file");
    const fileLabel = item.querySelector(".file-label");
    if (uploadsEnabled) {
      fileLabel.querySelector("span").textContent = note.hasAttachment ? "Replace file" : "Attach file";
      fileInput.addEventListener("change", () => uploadFile(note.id, fileInput.files[0]));
    } else {
      fileLabel.classList.add("disabled");
      fileLabel.title = "Uploads need S3: set S3_BUCKET (Stage 6 of the guide)";
      fileInput.disabled = true;
    }
    list.appendChild(item);
  }
}

// ---------- actions ----------

function startEdit(note) {
  $("note-id").value = note.id;
  $("title").value = note.title;
  $("content").value = note.content || "";
  $("form-title").textContent = "Edit note";
  $("save-btn").textContent = "Save changes";
  $("cancel-btn").hidden = false;
  updateCounter();
  $("title").focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateCounter() {
  $("counter").textContent = `${$("content").value.length} / 5000`;
}

function resetForm() {
  $("note-form").reset();
  updateCounter();
  $("note-id").value = "";
  $("form-title").textContent = "New note";
  $("save-btn").textContent = "Add note";
  $("cancel-btn").hidden = true;
}

async function saveNote(event) {
  event.preventDefault();
  const id = $("note-id").value;
  const body = JSON.stringify({ title: $("title").value.trim(), content: $("content").value });
  const options = { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body };
  $("save-btn").disabled = true;
  try {
    await api(id ? `/api/notes/${id}` : "/api/notes", options);
    showMessage(id ? "Note updated" : "Note added");
    resetForm();
    if (!id) page = 0;
    await loadNotes();
  } catch (e) {
    showMessage("Could not save: " + e.message, true);
  } finally {
    $("save-btn").disabled = false;
  }
}

async function deleteNote(note) {
  if (!confirm(`Delete "${note.title}"?`)) return;
  try {
    await api(`/api/notes/${note.id}`, { method: "DELETE" });
    showMessage("Note deleted");
    if ($("note-id").value === String(note.id)) resetForm();
    await loadNotes();
  } catch (e) {
    showMessage("Could not delete: " + e.message, true);
  }
}

async function uploadFile(id, file) {
  if (!file) return;
  const form = new FormData();
  form.append("file", file);                        // the field name the controller expects
  showMessage(`Uploading ${file.name} to S3…`);
  try {
    await api(`/api/notes/${id}/attachment`, { method: "POST", body: form });
    showMessage("File uploaded to S3");
    await loadNotes();
  } catch (e) {
    showMessage("Upload failed: " + e.message, true);
  }
}

async function downloadAttachment(id) {
  try {
    // The API returns a short-lived pre-signed S3 URL; the browser downloads straight from S3.
    const { url } = await api(`/api/notes/${id}/attachment`);
    window.open(url, "_blank", "noopener");
  } catch (e) {
    showMessage("Download failed: " + e.message, true);
  }
}

// ---------- start ----------

$("note-form").addEventListener("submit", saveNote);
$("cancel-btn").addEventListener("click", resetForm);
$("content").addEventListener("input", updateCounter);
$("note-form").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) $("note-form").requestSubmit();
  if (e.key === "Escape" && !$("cancel-btn").hidden) resetForm();
});
$("prev").addEventListener("click", () => { page--; loadNotes(); });
$("next").addEventListener("click", () => { page++; loadNotes(); });

loadInfo().then(loadNotes);
