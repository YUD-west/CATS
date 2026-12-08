import { api, errText } from './api.js';
import { mountShell } from './layout.js';
import { esc, toast } from './ui.js';

const root = document.getElementById('root');
const headActions = document.getElementById('headActions');
const filtersPanel = document.getElementById('filtersPanel');
const createUserDlg = document.getElementById('createUserDlg');
const createUserForm = document.getElementById('createUserForm');
const createUserErr = document.getElementById('createUserErr');
const adminGrantBox = document.getElementById('adminGrantBox');

const editUserDlg = document.getElementById('editUserDlg');
const editUserForm = document.getElementById('editUserForm');
const editUserErr = document.getElementById('editUserErr');

let currentUser = null;
let users = [];
let editingUserId = null;
let userFilters = { q: '', role: '', isActive: '' };

function syncAdminGrantBox() {
  const isAdmin = createUserForm.elements.role.value === 'ADMIN';
  adminGrantBox.hidden = !isAdmin;
  createUserForm.elements.currentAdminPassword.required = isAdmin;
}

function renderFilterBar() {
  filtersPanel.hidden = false;
  filtersPanel.innerHTML = `
    <form id="userFilterForm" class="filter-bar">
      <label>Search
        <input id="userSearch" name="q" type="search" value="${esc(userFilters.q)}" placeholder="Name, email, or department" maxlength="120">
      </label>
      <label>Role
        <select id="userRoleFilter" name="role">
          <option value=""${userFilters.role === '' ? ' selected' : ''}>All</option>
          <option value="ADMIN"${userFilters.role === 'ADMIN' ? ' selected' : ''}>ADMIN</option>
          <option value="TEACHER"${userFilters.role === 'TEACHER' ? ' selected' : ''}>TEACHER</option>
        </select>
      </label>
      <label>Status
        <select id="userStatusFilter" name="isActive">
          <option value=""${userFilters.isActive === '' ? ' selected' : ''}>All</option>
          <option value="true"${userFilters.isActive === 'true' ? ' selected' : ''}>Active only</option>
          <option value="false"${userFilters.isActive === 'false' ? ' selected' : ''}>Inactive only</option>
        </select>
      </label>
      <div class="row">
        <button class="btn" type="button" id="resetUserFilters">Reset</button>
      </div>
    </form>
  `;

  document.getElementById('userFilterForm').addEventListener('submit', (e) => e.preventDefault());
  document.getElementById('userSearch').addEventListener('input', (e) => {
    userFilters.q = e.target.value;
    renderUsers();
  });
  document.getElementById('userRoleFilter').addEventListener('change', (e) => {
    userFilters.role = e.target.value;
    renderUsers();
  });
  document.getElementById('userStatusFilter').addEventListener('change', (e) => {
    userFilters.isActive = e.target.value;
    renderUsers();
  });
  document.getElementById('resetUserFilters').addEventListener('click', () => {
    userFilters = { q: '', role: '', isActive: '' };
    renderFilterBar();
    renderUsers();
  });
}

function renderUsers() {
  if (!users.length) {
    root.innerHTML = '<div class="state panel">No users found.</div>';
    return;
  }

  const q = userFilters.q.trim().toLowerCase();
  const filtered = users.filter((u) => {
    if (userFilters.role && u.role !== userFilters.role) return false;
    if (userFilters.isActive === 'true' && !u.isActive) return false;
    if (userFilters.isActive === 'false' && u.isActive) return false;
    if (q) {
      const hay = `${u.fullName} ${u.email} ${u.department ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    root.innerHTML = '<div class="state panel">No users match these filters.</div>';
    return;
  }

  root.innerHTML = `
    <div class="panel tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Full Name</th>
            <th>Email</th>
            <th>Role</th>
            <th>Department</th>
            <th>Status</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((u) => `
            <tr>
              <td><b>${esc(u.fullName)}</b>${u.id === currentUser.id ? ' <span class="muted small">(You)</span>' : ''}</td>
              <td>${esc(u.email)}</td>
              <td><span class="pill ${u.role}">${esc(u.role)}</span></td>
              <td>${esc(u.department ?? '—')}</td>
              <td><span class="pill ${u.isActive ? 'ACTIVE' : 'INACTIVE'}">${u.isActive ? 'Active' : 'Inactive'}</span></td>
              <td>${esc(new Date(u.createdAt).toLocaleDateString())}</td>
              <td><button class="btn sm" data-edit="${esc(u.id)}" type="button">Manage</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <p class="muted small">Showing ${filtered.length} of ${users.length} user(s).</p>
  `;
}

async function load() {
  root.innerHTML = '<div class="state">Loading users…</div>';
  try {
    const data = await api('/users');
    users = data.users;
    renderUsers();
  } catch (e) {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}</div>`;
  }
}

document.getElementById('newUserRole').addEventListener('change', syncAdminGrantBox);
document.getElementById('createUserCancel').addEventListener('click', () => createUserDlg.close());
document.getElementById('editUserCancel').addEventListener('click', () => editUserDlg.close());

createUserForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  createUserErr.hidden = true;
  const els = createUserForm.elements;
  const role = els.role.value;
  const payload = {
    fullName: els.fullName.value.trim(),
    email: els.email.value.trim(),
    password: els.password.value,
    role,
    department: els.department.value.trim() || null
  };
  if (role === 'ADMIN') {
    payload.confirmAdminCreation = els.confirmAdminCreation.checked;
    payload.currentAdminPassword = els.currentAdminPassword.value;
  }
  try {
    await api('/users', { method: 'POST', body: payload });
    createUserDlg.close();
    createUserForm.reset();
    syncAdminGrantBox();
    toast('User account created.');
    load();
  } catch (err) {
    createUserErr.textContent = errText(err);
    createUserErr.hidden = false;
  }
});

root.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-edit]');
  if (!btn) return;
  const id = Number(btn.dataset.edit);
  const u = users.find((x) => x.id === id);
  if (!u) return;
  editingUserId = id;
  document.getElementById('editUserLabel').textContent = `${u.email} (ID #${u.id})`;
  editUserForm.elements.fullName.value = u.fullName;
  editUserForm.elements.department.value = u.department ?? '';
  editUserForm.elements.role.value = u.role;
  editUserForm.elements.isActive.checked = Boolean(u.isActive);
  editUserErr.hidden = true;
  editUserDlg.showModal();
});

editUserForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  editUserErr.hidden = true;
  const els = editUserForm.elements;
  const original = users.find((x) => x.id === editingUserId);
  const nextActive = els.isActive.checked;
  const nextRole = els.role.value;

  if (original && ((original.isActive && !nextActive) || original.role !== nextRole)) {
    if (!confirm('Confirm updating role/activation status? Any active sessions for this user will be immediately revoked.')) {
      return;
    }
  }

  try {
    await api(`/users/${encodeURIComponent(editingUserId)}`, {
      method: 'PATCH',
      body: {
        fullName: els.fullName.value.trim(),
        department: els.department.value.trim() || null,
        role: nextRole,
        isActive: nextActive
      }
    });
    editUserDlg.close();
    toast('User updated.');
    load();
  } catch (err) {
    editUserErr.textContent = errText(err);
    editUserErr.hidden = false;
  }
});

mountShell('users.html')
  .then((u) => {
    currentUser = u;
    if (u.role !== 'ADMIN') {
      root.innerHTML = '<div class="state error panel">Administrator authorization is required to access User Management.</div>';
      return;
    }
    headActions.innerHTML = '<button class="btn primary" id="addUserBtn" type="button">+ Create User</button>';
    document.getElementById('addUserBtn').addEventListener('click', () => {
      createUserForm.reset();
      syncAdminGrantBox();
      createUserErr.hidden = true;
      createUserDlg.showModal();
    });
    renderFilterBar();
    load();
  })
  .catch((e) => {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}</div>`;
  });
