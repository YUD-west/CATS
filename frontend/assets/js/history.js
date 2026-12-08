import { api, errText, fetchAllClassrooms } from './api.js';
import { mountShell } from './layout.js';
import { esc } from './ui.js';

const root = document.getElementById('root');
const tabsEl = document.getElementById('tabs');
const filtersPanel = document.getElementById('filtersPanel');

let user = null;
let tab = 'reservations';
let page = 1;
let classrooms = [];
let usersList = [];
let filters = {};

const AUDIT_ACTIONS = [
  'ADMIN_CREATED_BY_ADMIN',
  'BOOTSTRAP_ADMIN_CREATED',
  'CLASSROOM_CREATED',
  'CLASSROOM_DELETED',
  'CLASSROOM_STATUS_CHANGED',
  'CLASSROOM_UPDATED',
  'EQUIPMENT_REPORT_CREATED',
  'EQUIPMENT_REPORT_UPDATED',
  'LOGIN_BLOCKED_INACTIVE',
  'LOGIN_FAILED',
  'LOGIN_SUCCESS',
  'LOGOUT',
  'LOGOUT_ALL',
  'MAINTENANCE_BLOCKING_CHANGED',
  'MAINTENANCE_CREATED',
  'MAINTENANCE_UPDATED',
  'PASSWORD_CHANGED',
  'RESERVATION_ADMIN_INTERVENED',
  'RESERVATION_CREATED',
  'RESERVATION_RELEASED',
  'USER_ACTIVATED',
  'USER_CREATED',
  'USER_DEACTIVATED',
  'USER_ROLE_CHANGED',
  'USER_UPDATED'
];

async function loadFilterLookups() {
  classrooms = await fetchAllClassrooms();
  if (user.role === 'ADMIN') {
    const usersRes = await api('/users');
    usersList = usersRes.users;
  }
}

function renderTabs() {
  if (user.role !== 'ADMIN') {
    tabsEl.innerHTML = '';
    return;
  }
  tabsEl.innerHTML = `
    <button class="btn ${tab === 'reservations' ? 'on' : ''}" data-tab="reservations" type="button">Reservation History</button>
    <button class="btn ${tab === 'audit' ? 'on' : ''}" data-tab="audit" type="button">System Audit Logs (Append-Only)</button>
  `;
}

function renderFilters() {
  const roomOpts = classrooms
    .map((c) => `<option value="${esc(c.id)}"${String(c.id) === filters.classroomId ? ' selected' : ''}>${esc(c.building)} · ${esc(c.roomNumber)}</option>`)
    .join('');

  if (tab === 'reservations') {
    const teacherOpts = usersList
      .filter((u) => u.role === 'TEACHER')
      .map((u) => `<option value="${esc(u.id)}"${String(u.id) === filters.teacherId ? ' selected' : ''}>${esc(u.fullName)}</option>`)
      .join('');

    filtersPanel.innerHTML = `
      <form id="filterForm" class="filter-bar">
        <label>Classroom
          <select name="classroomId"><option value="">All</option>${roomOpts}</select>
        </label>
        ${user.role === 'ADMIN' ? `<label>Teacher<select name="teacherId"><option value="">All</option>${teacherOpts}</select></label>` : ''}
        <label>Status
          <select name="status">
            <option value="">All</option>
            ${['ACTIVE', 'RELEASED', 'CANCELLED'].map((s) => `<option value="${s}"${filters.status === s ? ' selected' : ''}>${s}</option>`).join('')}
          </select>
        </label>
        <div class="row">
          <button class="btn primary" type="submit">Apply</button>
          <button class="btn" type="button" id="resetFilters">Reset</button>
        </div>
      </form>
    `;
  } else {
    const actorOpts = usersList
      .map((u) => `<option value="${esc(u.id)}"${String(u.id) === filters.actorId ? ' selected' : ''}>${esc(u.fullName)} (${esc(u.role)})</option>`)
      .join('');

    filtersPanel.innerHTML = `
      <form id="filterForm" class="filter-bar">
        <label>Classroom
          <select name="classroomId"><option value="">All</option>${roomOpts}</select>
        </label>
        <label>Actor
          <select name="actorId"><option value="">All</option>${actorOpts}</select>
        </label>
        <label>Entity Type
          <select name="entityType">
            <option value="">All</option>
            ${['AUTH', 'USER', 'CLASSROOM', 'RESERVATION', 'MAINTENANCE', 'EQUIPMENT_REPORT'].map((e) => `<option value="${e}"${filters.entityType === e ? ' selected' : ''}>${e}</option>`).join('')}
          </select>
        </label>
        <label>Action
          <input name="action" list="auditActions" value="${esc(filters.action ?? '')}" placeholder="e.g. RESERVATION_CREATED" maxlength="80">
          <datalist id="auditActions">${AUDIT_ACTIONS.map((a) => `<option value="${a}">`).join('')}</datalist>
        </label>
        <label>From Date
          <input name="from" type="date" value="${esc(filters.from ?? '')}">
        </label>
        <label>To Date
          <input name="to" type="date" value="${esc(filters.to ?? '')}">
        </label>
        <div class="row">
          <button class="btn primary" type="submit">Apply</button>
          <button class="btn" type="button" id="resetFilters">Reset</button>
        </div>
      </form>
    `;
  }

  document.getElementById('filterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    filters = {};
    for (const [k, v] of fd.entries()) {
      const s = String(v).trim();
      if (s) filters[k] = s;
    }
    page = 1;
    load();
  });

  document.getElementById('resetFilters').addEventListener('click', () => {
    filters = {};
    page = 1;
    renderFilters();
    load();
  });
}

async function load() {
  root.innerHTML = '<div class="state">Loading…</div>';
  try {
    if (tab === 'reservations') {
      const data = await api('/history/reservations', { query: { ...filters, page, limit: 25 } });
      const pg = data.pagination;
      if (!data.items.length) {
        root.innerHTML = '<div class="state panel">No reservation history records match these filters.</div>';
        return;
      }
      root.innerHTML = `
        <div class="panel tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Classroom</th>
                ${user.role === 'ADMIN' ? '<th>Teacher</th>' : ''}
                <th>Status</th>
                <th>Reserved At</th>
                <th>Released / Cancelled</th>
                <th>Notes / Intervention</th>
              </tr>
            </thead>
            <tbody>
              ${data.items.map((r) => `
                <tr>
                  <td><b>${esc(r.classroom?.building)} · ${esc(r.classroom?.roomNumber)}</b></td>
                  ${user.role === 'ADMIN' ? `<td>${esc(r.teacher?.fullName ?? r.teacherId)}</td>` : ''}
                  <td><span class="pill ${r.status}">${esc(r.status)}</span></td>
                  <td>${esc(new Date(r.reservedAt).toLocaleString())}</td>
                  <td>${r.releasedAt ? esc(new Date(r.releasedAt).toLocaleString()) : '—'}</td>
                  <td class="wrap">
                    ${r.notes ? `<div>${esc(r.notes)}</div>` : ''}
                    ${r.interventionReason ? `<div class="error small">Intervention${r.intervenedBy ? ` by ${esc(r.intervenedBy.fullName)}` : ''}: ${esc(r.interventionReason)}</div>` : ''}
                    ${!r.notes && !r.interventionReason ? '—' : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="row">
          <button class="btn" id="prevPg"${pg.page <= 1 ? ' disabled' : ''}>Previous</button>
          <span class="muted small">Page ${pg.page} of ${pg.totalPages}</span>
          <button class="btn" id="nextPg"${pg.page >= pg.totalPages ? ' disabled' : ''}>Next</button>
        </div>
      `;
    } else {
      const query = { ...filters, page, limit: 25 };
      if (query.to && /^\d{4}-\d{2}-\d{2}$/.test(query.to)) {
        query.to = `${query.to}T23:59:59.999Z`;
      }
      const data = await api('/history/audit', { query });
      const pg = data.pagination;
      if (!data.items.length) {
        root.innerHTML = '<div class="state panel">No audit log entries match these filters.</div>';
        return;
      }
      root.innerHTML = `
        <p class="notice">Audit records are append-only and cannot be edited or deleted.</p>
        <div class="panel tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Classroom</th>
                <th>Details</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              ${data.items.map((a) => `
                <tr>
                  <td>${esc(new Date(a.createdAt).toLocaleString())}</td>
                  <td>${a.actor ? `${esc(a.actor.fullName)} (${esc(a.actor.role)})` : 'System'}</td>
                  <td><b>${esc(a.action)}</b></td>
                  <td>${esc(a.entityType)}${a.entityId ? ` #${esc(a.entityId)}` : ''}</td>
                  <td>${a.classroom ? `${esc(a.classroom.building)} · ${esc(a.classroom.roomNumber)}` : '—'}</td>
                  <td class="wrap small">${a.details ? esc(JSON.stringify(a.details)) : '—'}</td>
                  <td>${esc(a.ipAddress ?? '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="row">
          <button class="btn" id="prevPg"${pg.page <= 1 ? ' disabled' : ''}>Previous</button>
          <span class="muted small">Page ${pg.page} of ${pg.totalPages}</span>
          <button class="btn" id="nextPg"${pg.page >= pg.totalPages ? ' disabled' : ''}>Next</button>
        </div>
      `;
    }

    document.getElementById('prevPg')?.addEventListener('click', () => { page--; load(); });
    document.getElementById('nextPg')?.addEventListener('click', () => { page++; load(); });
  } catch (e) {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}</div>`;
  }
}

tabsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tab]');
  if (!btn) return;
  tab = btn.dataset.tab;
  filters = {};
  page = 1;
  renderTabs();
  renderFilters();
  load();
});

mountShell('history.html')
  .then(async (u) => {
    user = u;
    await loadFilterLookups();
    renderTabs();
    renderFilters();
    load();
  })
  .catch((e) => {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}</div>`;
  });
