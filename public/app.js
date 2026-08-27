let groupCode = "";
let notes = [];

const $ = (selector) => document.querySelector(selector);

function headers() {
  return {
    "x-access-code": groupCode
  };
}

function showAccessError(message) {
  $("#access-error").textContent = message;
  $("#access-error").hidden = false;
}

function formatSize(bytes) {
  if (bytes < 1024 * 1024) {
    return `${Math.ceil(bytes / 1024)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function getJson(response) {
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

function drawNotes(items) {
  notes = items;

  const searchText = $("#search").value.toLowerCase();

  const visibleNotes = notes.filter((note) =>
    note.name.toLowerCase().includes(searchText)
  );

  $("#notes-list").innerHTML = "";

  visibleNotes.forEach((note) => {
    const row = document.createElement("article");
    row.className = "note";

    row.innerHTML = `
      <div class="note-icon">PDF</div>
      <div class="note-info">
        <p class="note-title"></p>
        <p class="note-meta"></p>
      </div>
      <button class="open">Open PDF</button>
    `;

    row.querySelector(".note-title").textContent = note.name;

    row.querySelector(".note-meta").textContent =
      `${formatSize(note.size)} · ${new Date(note.createdTime).toLocaleDateString()}`;

    row.querySelector(".open").addEventListener("click", () => {
  window.open(
    `/api/notes/${encodeURIComponent(note.id)}/pdf`,
    "_blank",
    "noopener"
  );
});
    $("#notes-list").append(row);
  });

  $("#empty-message").hidden = visibleNotes.length !== 0;
}

async function loadNotes() {
  const response = await fetch("/api/notes", {
    headers: headers()
  });

  const data = await getJson(response);
  drawNotes(data);
}

$("#access-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  groupCode = $("#access-code").value;

  try {
    await loadNotes();

    $("#access-card").hidden = true;
    $("#app").hidden = false;
  } catch (error) {
    showAccessError(error.message);
  }
});

$("#pdf-file").addEventListener("change", () => {
  const file = $("#pdf-file").files[0];
  $("#file-name").textContent = file?.name || "Choose a PDF (up to 10 MB)";
});

$("#upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const button = $("#upload-button");
  const status = $("#upload-status");

  button.disabled = true;
  status.hidden = false;
  status.className = "status";
  status.textContent = "Uploading…";

  try {
    const response = await fetch("/api/notes", {
      method: "POST",
      headers: headers(),
      body: new FormData(event.target)
    });

    await getJson(response);

    event.target.reset();
    $("#file-name").textContent = "Choose a PDF (up to 10 MB)";
    status.textContent = "Uploaded successfully.";

    await loadNotes();
  } catch (error) {
    status.className = "status error";
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$("#search").addEventListener("input", () => {
  drawNotes(notes);
});