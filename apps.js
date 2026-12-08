let config = {};
let categoriesCache = [];

const statusEl = document.getElementById("status-message");
const categoryForm = document.getElementById("category-form");
const newCategoryInput = document.getElementById("new-category-name");
const categoryListEl = document.getElementById("category-list");

const taskForm = document.getElementById("task-form");
const editIdInput = document.getElementById("edit-task-id");
const titleInput = document.getElementById("task-title");
const descInput = document.getElementById("task-description");
const categorySelect = document.getElementById("task-category");
const submitBtn = document.getElementById("task-submit");
const cancelBtn = document.getElementById("cancel-edit");

const filterCategoryEl = document.getElementById("filter-category");
const filterStatusEl = document.getElementById("filter-status");
const taskListEl = document.getElementById("task-list");

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#c0392b" : "#27ae60";
}

function getHeaders(extra = {}) {
  return {
    apikey: config.supabasePublishableKey,
    Authorization: `Bearer ${config.supabasePublishableKey}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

function restUrl(path) {
  return `${config.supabaseUrl}/rest/v1/${path}`;
}

async function init() {
  try {
    const res = await fetch("config.json");
    if (!res.ok) throw new Error("Failed to load config.json");
    config = await res.json();
    await loadCategories();
    await loadFilteredTasks();
  } catch (err) {
    setStatus(`Initialization error: ${err.message}`, true);
  }
}

async function loadCategories() {
  const res = await fetch(restUrl("categories?select=*&order=id.asc"), {
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to load categories`);
  categoriesCache = await res.json();

  categoryListEl.innerHTML = "";
  const prevTaskCat = categorySelect.value;
  const prevFilterCat = filterCategoryEl.value;

  categorySelect.innerHTML = `<option value="">-- No Category --</option>`;
  filterCategoryEl.innerHTML = `<option value="all">All Categories</option>`;

  categoriesCache.forEach((cat) => {
    const li = document.createElement("li");
    li.textContent = cat.name;
    categoryListEl.appendChild(li);

    const opt1 = document.createElement("option");
    opt1.value = cat.id;
    opt1.textContent = cat.name;
    categorySelect.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = cat.id;
    opt2.textContent = cat.name;
    filterCategoryEl.appendChild(opt2);
  });

  if (prevTaskCat) categorySelect.value = prevTaskCat;
  if (prevFilterCat) filterCategoryEl.value = prevFilterCat;
}

categoryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = newCategoryInput.value.trim();
  if (!name) return;

  try {
    const res = await fetch(restUrl("categories"), {
      method: "POST",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: Could not create category`);
    newCategoryInput.value = "";
    setStatus("Category added.");
    await loadCategories();
  } catch (err) {
    setStatus(`Category error: ${err.message}`, true);
  }
});

function buildFilteredQuery() {
  const catVal = filterCategoryEl.value;
  const statusVal = filterStatusEl.value;
  const params = ["select=*,categories(name)", "order=id.asc"];

  if (catVal !== "all") {
    params.push(`category_id=eq.${encodeURIComponent(catVal)}`);
  }
  if (statusVal !== "all") {
    params.push(`completed=eq.${encodeURIComponent(statusVal)}`);
  }
  return `tasks?${params.join("&")}`;
}

async function loadFilteredTasks() {
  try {
    const res = await fetch(restUrl(buildFilteredQuery()), {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to fetch tasks`);
    const tasks = await res.json();
    renderTasks(tasks);
  } catch (err) {
    setStatus(`Error loading tasks: ${err.message}`, true);
  }
}

filterCategoryEl.addEventListener("change", loadFilteredTasks);
filterStatusEl.addEventListener("change", loadFilteredTasks);

function renderTasks(tasks) {
  taskListEl.innerHTML = "";
  if (tasks.length === 0) {
    taskListEl.innerHTML = "<p>No matching tasks found.</p>";
    return;
  }

  tasks.forEach((task) => {
    const categoryName = task.categories?.name || "Uncategorized";
    const item = document.createElement("div");
    item.className = "task-item";
    item.setAttribute("data-id", task.id);

    item.innerHTML = `
      <h3 class="task-title">${escapeHtml(task.title)}</h3>
      <p class="task-description">${escapeHtml(task.description || "")}</p>
      <p class="task-category">Category: ${escapeHtml(categoryName)}</p>
      <p class="task-status">Status: ${task.completed ? "Completed" : "Incomplete"}</p>
      <div class="task-actions">
        <button type="button" class="toggle-task">
          ${task.completed ? "Mark Incomplete" : "Mark Completed"}
        </button>
        <button type="button" class="edit-task">Edit</button>
        <button type="button" class="delete-task">Delete</button>
      </div>
    `;

    item.querySelector(".toggle-task").addEventListener("click", () => toggleTask(task));
    item.querySelector(".edit-task").addEventListener("click", () => startEdit(task));
    item.querySelector(".delete-task").addEventListener("click", () => deleteTask(task.id));

    taskListEl.appendChild(item);
  });
}

taskForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  const description = descInput.value.trim();
  const category_id = categorySelect.value ? Number(categorySelect.value) : null;
  const editId = editIdInput.value;

  if (!title) {
    setStatus("Task title is required.", true);
    return;
  }

  try {
    if (editId) {
      const res = await fetch(restUrl(`tasks?id=eq.${editId}`), {
        method: "PATCH",
        headers: getHeaders({ Prefer: "return=representation" }),
        body: JSON.stringify({ title, description, category_id }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to update task`);
      setStatus("Task updated.");
    } else {
      const res = await fetch(restUrl("tasks"), {
        method: "POST",
        headers: getHeaders({ Prefer: "return=representation" }),
        body: JSON.stringify({ title, description, completed: false, category_id }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to create task`);
      setStatus("Task created.");
    }

    resetForm();
    await loadFilteredTasks();
  } catch (err) {
    setStatus(`Save error: ${err.message}`, true);
  }
});

async function toggleTask(task) {
  try {
    const res = await fetch(restUrl(`tasks?id=eq.${task.id}`), {
      method: "PATCH",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify({ completed: !task.completed }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to update status`);
    setStatus("Task status updated.");
    await loadFilteredTasks();
  } catch (err) {
    setStatus(`Toggle error: ${err.message}`, true);
  }
}

async function deleteTask(id) {
  try {
    const res = await fetch(restUrl(`tasks?id=eq.${id}`), {
      method: "DELETE",
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to delete task`);
    if (editIdInput.value === String(id)) resetForm();
    setStatus("Task deleted.");
    await loadFilteredTasks();
  } catch (err) {
    setStatus(`Delete error: ${err.message}`, true);
  }
}

function startEdit(task) {
  editIdInput.value = task.id;
  titleInput.value = task.title;
  descInput.value = task.description || "";
  categorySelect.value = task.category_id ? String(task.category_id) : "";
  submitBtn.textContent = "Update Task";
  cancelBtn.style.display = "inline-block";
}

function resetForm() {
  editIdInput.value = "";
  taskForm.reset();
  categorySelect.value = "";
  submitBtn.textContent = "Add Task";
  cancelBtn.style.display = "none";
}

cancelBtn.addEventListener("click", resetForm);

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

init();