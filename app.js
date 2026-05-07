/* ========================
   TASKFLOW — APP.JS
======================== */

// ── State ──────────────────────────────────────────────────────────────────
let tasks = [];
let emailSettings = {
  publicKey: '',
  serviceId: '',
  templateId: '',
  alertEmail: '',
  alertTime: '08:00',
  enabled: false,
};
let currentFilter = 'all';
let searchQuery = '';
let currentSort = 'createdDesc';
let editingTaskId = null;
let alertCheckInterval = null;

// ── Init ───────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadFromStorage();
  initEmailJS();
  bindEvents();
  setDefaultDate();
  renderAll();
  scheduleAlertChecker();
});

// ── Storage ─────────────────────────────────────────────────────────────────
function loadFromStorage() {
  try {
    const t = localStorage.getItem('tf_tasks');
    const e = localStorage.getItem('tf_email');
    if (t) tasks = JSON.parse(t);
    if (e) emailSettings = { ...emailSettings, ...JSON.parse(e) };
  } catch (err) { console.error('Storage load error', err); }
}

function saveTasks() { localStorage.setItem('tf_tasks', JSON.stringify(tasks)); }
function saveEmailSettings() { localStorage.setItem('tf_email', JSON.stringify(emailSettings)); }

// ── EmailJS Init ─────────────────────────────────────────────────────────────
function initEmailJS() {
  if (emailSettings.publicKey) {
    try { emailjs.init(emailSettings.publicKey); } catch (_) {}
  }
}

// ── Generate ID ──────────────────────────────────────────────────────────────
function genId() { return `tf_${Date.now()}_${Math.random().toString(36).slice(2,7)}`; }

// ── Task CRUD ────────────────────────────────────────────────────────────────
function addTask(data) {
  const task = {
    id: genId(),
    title: data.title.trim(),
    description: data.description?.trim() || '',
    category: data.category || 'personal',
    priority: data.priority || 'medium',
    dueDate: data.dueDate || '',
    dueTime: data.dueTime || '',
    completed: false,
    createdAt: new Date().toISOString(),
    completedAt: null,
  };
  tasks.unshift(task);
  saveTasks();
  renderAll();
  showToast(`"${task.title}" added!`, 'success');
}

function updateTask(id, data) {
  const idx = tasks.findIndex(t => t.id === id);
  if (idx === -1) return;
  tasks[idx] = {
    ...tasks[idx],
    title: data.title.trim(),
    description: data.description?.trim() || '',
    category: data.category,
    priority: data.priority,
    dueDate: data.dueDate,
    dueTime: data.dueTime,
  };
  saveTasks();
  renderAll();
  showToast('Task updated!', 'success');
}

function deleteTask(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  tasks = tasks.filter(t => t.id !== id);
  saveTasks();
  renderAll();
  showToast(`"${task.title}" deleted.`, 'warning');
}

function toggleComplete(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  task.completedAt = task.completed ? new Date().toISOString() : null;
  saveTasks();
  renderAll();
  showToast(task.completed ? '✅ Task completed!' : '↩️ Marked as pending.', task.completed ? 'success' : 'info');
}

function clearAllTasks() {
  if (!tasks.length) { showToast('No tasks to clear.', 'info'); return; }
  const count = tasks.length;
  tasks = [];
  saveTasks();
  renderAll();
  showToast(`Cleared ${count} task${count > 1 ? 's' : ''}.`, 'warning');
}

// ── Task Status Helpers ──────────────────────────────────────────────────────
function isOverdue(task) {
  if (task.completed || !task.dueDate) return false;
  const due = new Date(`${task.dueDate}${task.dueTime ? 'T' + task.dueTime : 'T23:59'}`);
  return due < new Date();
}

function getFilteredSortedTasks() {
  let list = [...tasks];

  // Filter
  if (currentFilter === 'pending') list = list.filter(t => !t.completed);
  else if (currentFilter === 'completed') list = list.filter(t => t.completed);
  else if (currentFilter === 'overdue') list = list.filter(t => isOverdue(t));
  else if (currentFilter === 'high') list = list.filter(t => t.priority === 'high' && !t.completed);

  // Search
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(t =>
      t.title.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
    );
  }

  // Sort
  list.sort((a, b) => {
    if (currentSort === 'createdDesc') return new Date(b.createdAt) - new Date(a.createdAt);
    if (currentSort === 'createdAsc') return new Date(a.createdAt) - new Date(b.createdAt);
    if (currentSort === 'dueAsc') {
      const da = a.dueDate ? new Date(`${a.dueDate}T${a.dueTime||'23:59'}`) : Infinity;
      const db = b.dueDate ? new Date(`${b.dueDate}T${b.dueTime||'23:59'}`) : Infinity;
      return da - db;
    }
    if (currentSort === 'dueDesc') {
      const da = a.dueDate ? new Date(`${a.dueDate}T${a.dueTime||'23:59'}`) : -Infinity;
      const db = b.dueDate ? new Date(`${b.dueDate}T${b.dueTime||'23:59'}`) : -Infinity;
      return db - da;
    }
    if (currentSort === 'priority') {
      const p = { high: 0, medium: 1, low: 2 };
      return (p[a.priority] || 1) - (p[b.priority] || 1);
    }
    return 0;
  });

  return list;
}

// ── Render ───────────────────────────────────────────────────────────────────
function renderAll() {
  renderStats();
  renderTaskList();
}

function renderStats() {
  const total = tasks.length;
  const completed = tasks.filter(t => t.completed).length;
  const pending = tasks.filter(t => !t.completed).length;
  const overdue = tasks.filter(t => isOverdue(t)).length;

  document.getElementById('totalCount').textContent = total;
  document.getElementById('completedCount').textContent = completed;
  document.getElementById('pendingStatCount').textContent = pending;
  document.getElementById('overdueCount').textContent = overdue;
  document.getElementById('pendingCount').textContent = pending;
}

function renderTaskList() {
  const list = getFilteredSortedTasks();
  const container = document.getElementById('taskList');
  const empty = document.getElementById('emptyState');

  container.innerHTML = '';

  if (list.length === 0) {
    empty.classList.remove('hidden');
    if (searchQuery) {
      document.getElementById('emptyTitle').textContent = 'No tasks found';
      document.getElementById('emptySubtitle').textContent = `No tasks match "${searchQuery}". Try a different search.`;
    } else if (currentFilter !== 'all') {
      document.getElementById('emptyTitle').textContent = 'Nothing here!';
      document.getElementById('emptySubtitle').textContent = `No tasks matching this filter.`;
    } else {
      document.getElementById('emptyTitle').textContent = 'No tasks yet!';
      document.getElementById('emptySubtitle').textContent = 'Add your first task above to get started.';
    }
    return;
  }

  empty.classList.add('hidden');
  list.forEach(task => {
    container.appendChild(createTaskCard(task));
  });
}

function createTaskCard(task) {
  const overdue = isOverdue(task);
  const card = document.createElement('div');
  card.className = `task-card priority-${task.priority}${task.completed ? ' completed' : ''}${overdue ? ' overdue' : ''}`;
  card.dataset.id = task.id;

  const dueBadge = task.dueDate
    ? `<span class="badge ${overdue ? 'badge-overdue' : 'badge-due'}">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
          <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
        </svg>
        ${formatDate(task.dueDate)}${task.dueTime ? ' ' + formatTime(task.dueTime) : ''}${overdue ? ' · Overdue' : ''}
      </span>`
    : '';

  const catLabels = { personal:'🏠 Personal', work:'💼 Work', health:'❤️ Health', learning:'📚 Learning', finance:'💰 Finance', other:'📌 Other' };
  const priLabels = { low:'🟢 Low', medium:'🟡 Medium', high:'🔴 High' };

  card.innerHTML = `
    <div class="task-check-wrapper">
      <div class="task-checkbox ${task.completed ? 'checked' : ''}" 
           role="checkbox" aria-checked="${task.completed}" 
           aria-label="Mark task ${task.completed ? 'incomplete' : 'complete'}"
           tabindex="0" data-action="toggle" data-id="${task.id}"></div>
    </div>
    <div class="task-content">
      <div class="task-title">${escapeHtml(task.title)}</div>
      ${task.description ? `<div class="task-desc">${escapeHtml(task.description)}</div>` : ''}
      <div class="task-badges">
        <span class="badge badge-category">${catLabels[task.category] || task.category}</span>
        <span class="badge badge-priority-${task.priority}">${priLabels[task.priority]}</span>
        ${dueBadge}
      </div>
    </div>
    <div class="task-actions">
      <button class="task-action-btn edit" aria-label="Edit task" data-action="edit" data-id="${task.id}" title="Edit">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      </button>
      <button class="task-action-btn delete" aria-label="Delete task" data-action="delete" data-id="${task.id}" title="Delete">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
      </button>
    </div>
  `;
  return card;
}

// ── Event Binding ────────────────────────────────────────────────────────────
function bindEvents() {
  // Add Task Form
  document.getElementById('taskForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('taskTitle').value.trim();
    if (!title) { showToast('Please enter a task title.', 'error'); return; }
    addTask({
      title,
      description: document.getElementById('taskDesc').value,
      category: document.getElementById('taskCategory').value,
      priority: document.getElementById('taskPriority').value,
      dueDate: document.getElementById('taskDueDate').value,
      dueTime: document.getElementById('taskDueTime').value,
    });
    document.getElementById('taskForm').reset();
    setDefaultDate();
  });

  // Clear Form
  document.getElementById('clearFormBtn').addEventListener('click', () => {
    document.getElementById('taskForm').reset();
    setDefaultDate();
  });

  // Collapse Add Task Panel
  const toggleBtn = document.getElementById('toggleAddTask');
  const addTaskBody = document.getElementById('addTaskBody');
  toggleBtn.addEventListener('click', () => {
    const isCollapsed = addTaskBody.classList.toggle('collapsed');
    toggleBtn.classList.toggle('collapsed', isCollapsed);
    toggleBtn.setAttribute('aria-expanded', !isCollapsed);
  });

  // Task List Events (event delegation)
  document.getElementById('taskList').addEventListener('click', handleTaskListClick);
  document.getElementById('taskList').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') handleTaskListClick(e);
  });

  // Search
  const searchInput = document.getElementById('searchInput');
  const searchClear = document.getElementById('searchClear');
  searchInput.addEventListener('input', e => {
    searchQuery = e.target.value;
    searchClear.classList.toggle('visible', !!searchQuery);
    renderTaskList();
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    searchClear.classList.remove('visible');
    renderTaskList();
  });

  // Filters
  document.getElementById('filterTabs').addEventListener('click', e => {
    const tab = e.target.closest('.filter-tab');
    if (!tab) return;
    document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentFilter = tab.dataset.filter;
    renderTaskList();
  });

  // Sort
  document.getElementById('sortSelect').addEventListener('change', e => {
    currentSort = e.target.value;
    renderTaskList();
  });

  // Clear All
  document.getElementById('clearAllBtn').addEventListener('click', () => {
    if (tasks.length === 0) { showToast('No tasks to clear.', 'info'); return; }
    if (confirm(`Delete all ${tasks.length} task(s)? This cannot be undone.`)) clearAllTasks();
  });

  // Email Settings Modal
  document.getElementById('emailSettingsBtn').addEventListener('click', openEmailModal);
  document.getElementById('closeEmailModal').addEventListener('click', closeEmailModal);
  document.getElementById('cancelEmailSettings').addEventListener('click', closeEmailModal);
  document.getElementById('emailModal').addEventListener('click', e => {
    if (e.target === document.getElementById('emailModal')) closeEmailModal();
  });
  document.getElementById('saveEmailSettings').addEventListener('click', handleSaveEmailSettings);
  document.getElementById('sendTestBtn').addEventListener('click', sendTestEmail);
  document.getElementById('sendPendingNowBtn').addEventListener('click', sendPendingEmailNow);

  // Edit Modal
  document.getElementById('closeEditModal').addEventListener('click', closeEditModal);
  document.getElementById('cancelEdit').addEventListener('click', closeEditModal);
  document.getElementById('editModal').addEventListener('click', e => {
    if (e.target === document.getElementById('editModal')) closeEditModal();
  });
  document.getElementById('saveEditBtn').addEventListener('click', handleSaveEdit);

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeEmailModal();
      closeEditModal();
    }
  });
}

function handleTaskListClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;
  if (action === 'toggle') toggleComplete(id);
  else if (action === 'edit') openEditModal(id);
  else if (action === 'delete') {
    if (confirm('Delete this task?')) deleteTask(id);
  }
}

// ── Email Modal ──────────────────────────────────────────────────────────────
function openEmailModal() {
  document.getElementById('ejsPublicKey').value = emailSettings.publicKey || '';
  document.getElementById('ejsServiceId').value = emailSettings.serviceId || '';
  document.getElementById('ejsTemplateId').value = emailSettings.templateId || '';
  document.getElementById('alertEmail').value = emailSettings.alertEmail || '';
  document.getElementById('alertTime').value = emailSettings.alertTime || '08:00';
  document.getElementById('alertEnabled').checked = emailSettings.enabled;
  const testArea = document.getElementById('emailTestArea');
  testArea.classList.toggle('hidden', !emailSettings.publicKey);
  document.getElementById('emailModal').classList.add('open');
}

function closeEmailModal() {
  document.getElementById('emailModal').classList.remove('open');
}

function handleSaveEmailSettings() {
  const key = document.getElementById('ejsPublicKey').value.trim();
  const svcId = document.getElementById('ejsServiceId').value.trim();
  const tplId = document.getElementById('ejsTemplateId').value.trim();
  const email = document.getElementById('alertEmail').value.trim();
  const time = document.getElementById('alertTime').value;
  const enabled = document.getElementById('alertEnabled').checked;

  if (!email) { showToast('Please enter an alert email address.', 'error'); return; }
  if (!isValidEmail(email)) { showToast('Please enter a valid email address.', 'error'); return; }

  emailSettings = { publicKey: key, serviceId: svcId, templateId: tplId, alertEmail: email, alertTime: time, enabled };
  saveEmailSettings();
  initEmailJS();
  closeEmailModal();
  showToast('Email settings saved!', 'success');

  if (enabled && key) {
    scheduleAlertChecker();
  }
}

// ── Edit Modal ───────────────────────────────────────────────────────────────
function openEditModal(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  editingTaskId = id;
  document.getElementById('editTaskId').value = id;
  document.getElementById('editTitle').value = task.title;
  document.getElementById('editDesc').value = task.description || '';
  document.getElementById('editCategory').value = task.category;
  document.getElementById('editPriority').value = task.priority;
  document.getElementById('editDueDate').value = task.dueDate || '';
  document.getElementById('editDueTime').value = task.dueTime || '';
  document.getElementById('editModal').classList.add('open');
}

function closeEditModal() {
  document.getElementById('editModal').classList.remove('open');
  editingTaskId = null;
}

function handleSaveEdit() {
  if (!editingTaskId) return;
  const title = document.getElementById('editTitle').value.trim();
  if (!title) { showToast('Task title cannot be empty.', 'error'); return; }
  updateTask(editingTaskId, {
    title,
    description: document.getElementById('editDesc').value,
    category: document.getElementById('editCategory').value,
    priority: document.getElementById('editPriority').value,
    dueDate: document.getElementById('editDueDate').value,
    dueTime: document.getElementById('editDueTime').value,
  });
  closeEditModal();
}

// ── Email Alerts ─────────────────────────────────────────────────────────────
function scheduleAlertChecker() {
  if (alertCheckInterval) clearInterval(alertCheckInterval);
  // Check every minute
  alertCheckInterval = setInterval(checkAndSendAlert, 60 * 1000);
  checkAndSendAlert(); // Check immediately too (only sends if exact time)
}

function checkAndSendAlert() {
  if (!emailSettings.enabled || !emailSettings.publicKey || !emailSettings.alertEmail) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const currentTime = `${hh}:${mm}`;
  const lastSent = localStorage.getItem('tf_lastAlertDate');
  const today = now.toISOString().slice(0, 10);

  if (currentTime === emailSettings.alertTime && lastSent !== today) {
    sendPendingEmail(false).then(sent => {
      if (sent) localStorage.setItem('tf_lastAlertDate', today);
    });
  }
}

async function sendPendingEmail(showResult = true) {
  const pending = tasks.filter(t => !t.completed);
  const overdue = pending.filter(t => isOverdue(t));

  if (pending.length === 0) {
    if (showResult) showToast('No pending tasks — nothing to send!', 'info');
    return false;
  }

  if (!emailSettings.publicKey || !emailSettings.serviceId || !emailSettings.templateId) {
    showToast('Please configure EmailJS settings first.', 'error');
    return false;
  }

  const pendingList = pending.map(t => {
    const due = t.dueDate ? ` (Due: ${formatDate(t.dueDate)}${t.dueTime ? ' ' + formatTime(t.dueTime) : ''})` : '';
    const over = isOverdue(t) ? ' ⚠️ OVERDUE' : '';
    const pri = t.priority.toUpperCase();
    return `• [${pri}] ${t.title}${due}${over}`;
  }).join('\n');

  const today = new Date().toLocaleDateString('en-US', { weekday:'long', year:'numeric', month:'long', day:'numeric' });

  try {
    await emailjs.send(
      emailSettings.serviceId,
      emailSettings.templateId,
      {
        to_email: emailSettings.alertEmail,
        to_name: emailSettings.alertEmail.split('@')[0],
        subject: `📋 TaskFlow: ${pending.length} Pending Task${pending.length > 1 ? 's' : ''} — ${today}`,
        pending_count: pending.length,
        overdue_count: overdue.length,
        task_list: pendingList,
        date: today,
        app_name: 'TaskFlow',
      }
    );
    if (showResult) showToast(`📧 Alert sent to ${emailSettings.alertEmail}!`, 'success');
    return true;
  } catch (err) {
    console.error('EmailJS error:', err);
    if (showResult) showToast('Failed to send email. Check your EmailJS settings.', 'error');
    return false;
  }
}

async function sendPendingEmailNow() {
  showToast('Sending email…', 'info');
  await sendPendingEmail(true);
}

async function sendTestEmail() {
  if (!emailSettings.publicKey || !emailSettings.serviceId || !emailSettings.templateId) {
    showToast('Please fill in all EmailJS settings first.', 'error');
    return;
  }
  showToast('Sending test email…', 'info');
  try {
    await emailjs.send(
      emailSettings.serviceId,
      emailSettings.templateId,
      {
        to_email: emailSettings.alertEmail,
        to_name: emailSettings.alertEmail.split('@')[0],
        subject: '✅ TaskFlow — Test Email',
        pending_count: 0,
        overdue_count: 0,
        task_list: '(This is a test email from TaskFlow)',
        date: new Date().toLocaleDateString(),
        app_name: 'TaskFlow',
      }
    );
    showToast('Test email sent successfully!', 'success');
  } catch (err) {
    console.error('Test email error:', err);
    showToast('Failed to send test email. Check your EmailJS settings.', 'error');
  }
}

// ── Toast System ─────────────────────────────────────────────────────────────
const ICONS = {
  success: `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
  error:   `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  warning: `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  info:    `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
};

function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `${ICONS[type] || ICONS.info}<span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 280);
  }, duration);
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function escapeHtml(str) {
  const d = document.createElement('div');
  d.appendChild(document.createTextNode(str));
  return d.innerHTML;
}

function isValidEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(timeStr) {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':');
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  return `${h12}:${m} ${ampm}`;
}

function setDefaultDate() {
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById('taskDueDate').value = today;
}
