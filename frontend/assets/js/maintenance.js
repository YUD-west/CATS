import { api, errText, fetchAllClassrooms } from './api.js';
import { mountShell } from './layout.js';
import { esc, toast } from './ui.js';

const root = document.getElementById('root');
const headActions = document.getElementById('headActions');
const tabsEl = document.getElementById('tabs');
const filtersPanel = document.getElementById('filtersPanel');

const createMaintDlg = document.getElementById('createMaintDlg');
const createMaintForm = document.getElementById('createMaintForm');
const createMaintErr = document.getElementById('createMaintErr');

const editMaintDlg = document.getElementById('editMaintDlg');
const editMaintForm = document.getElementById('editMaintForm');
const editMaintErr = document.getElementById('editMaintErr');

const createReportDlg = document.getElementById('createReportDlg');
const createReportForm = document.getElementById('createReportForm');
const createReportErr = document.getElementById('createReportErr');

const reviewReportDlg = document.getElementById('reviewReportDlg');
const reviewReportForm = document.getElementById('reviewReportForm');
const reviewReportErr = document.getElementById('reviewReportErr');

let user = null;
let tab = 'maintenance';
let page = 1;
let classrooms = [];
let maintItems = [];
let reportItems = [];
let activeMaintId = null;
let activeReportId = null;
let filterState = { classroomId: '', status: '', isBlocking: '' };

async function loadClassrooms() {
  classrooms = await fetchAllClassrooms();
  const options = classrooms
    .map((c) => `<option value="${esc(c.id)}">${esc(c.building)} · ${esc(c.roomNumber)} (${esc(c.computedStatus)})</option>`)
    .join('');
  document.getElementById('maintClassroomSelect').innerHTML = options || '<option value="">No classrooms</option>';
  document.getElementById('reportClassroomSelect').innerHTML = options || '<option value="">No classrooms</option>';
}

function renderTabs() {
  if (user.role !== 'ADMIN') {
    tabsEl.innerHTML = '';
    return;
  }
  tabsEl.innerHTML = `
    <button class="btn ${tab === 'maintenance' ? 'on' : ''}" data-tab="maintenance" type="button">Maintenance Records</button>
    <button class="btn ${tab === 'reports' ? 'on' : ''}" data-tab="reports" type="button">Equipment Reports</button>
  `;
}

function renderFilters() {
  const roomOpts = classrooms
    .map((c) => `<option value="${esc(c.id)}"${String(c.id) === filterState.classroomId ? ' selected' : ''}>${esc(c.building)} · ${esc(c.roomNumber)}</option>`)
    .join('');

  if (tab === 'maintenance') {
    filtersPanel.innerHTML = `
      <form id="filterForm" class="filter-bar">
        <label>Classroom
          <select name="classroomId"><option value="">All</option>${roomOpts}</select>
        </label>
        <label>Status
          <select name="status">
            <option value="">All</option>
            ${['REPORTED', 'IN_PROGRESS', 'RESOLVED'].map((s) => `<option value="${s}"${filterState.status === s ? ' selected' : ''}>${s}</option>`).join('')}
          </select>
        </label>
        <label>Blocking
          <select name="isBlocking">
            <option value="">All</option>
            <option value="true"${filterState.isBlocking === 'true' ? ' selected' : ''}>Blocking only</option>
            <option value="false"${filterState.isBlocking === 'false' ? ' selected' : ''}>Non-blocking only</option>
          </select>
        </label>
        <div class="row">
          <button class="btn primary" type="submit">Apply</button>
          <button class="btn" type="button" id="resetFilters">Reset</button>
        </div>
      </form>
    `;
  } else {
    filtersPanel.innerHTML = `
      <form id="filterForm" class="filter-bar">
        <label>Classroom
          <select name="classroomId"><option value="">All</option>${roomOpts}</select>
        </label>
        <label>Status
          <select name="status">
            <option value="">All</option>
            ${['OPEN', 'ACKNOWLEDGED', 'RESOLVED'].map((s) => `<option value="${s}"${filterState.status === s ? ' selected' : ''}>${s}</option>`).join('')}
          </select>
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
    filterState = {
      classroomId: String(fd.get('classroomId') ?? ''),
      status: String(fd.get('status') ?? ''),
      isBlocking: String(fd.get('isBlocking') ?? '')
    };
    page = 1;
    load();
  });

  document.getElementById('resetFilters').addEventListener('click', () => {
    filterState = { classroomId: '', status: '', isBlocking: '' };
    page = 1;
    renderFilters();
    load();
  });
}

async function load() {
  root.innerHTML = '<div class="state">Loading…</div>';
  try {
    if (tab === 'maintenance' && user.role === 'ADMIN') {
      const data = await api('/maintenance', {
        query: {
          classroomId: filterState.classroomId || undefined,
          status: filterState.status || undefined,
          isBlocking: filterState.isBlocking || undefined,
          page,
          limit: 20
        }
      });
      maintItems = data.items;
      const pg = data.pagination;
      if (!data.items.length) {
        root.innerHTML = '<div class="state panel">No maintenance records found.</div>';
        return;
      }
      root.innerHTML = `
        <div class="panel tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Classroom</th>
                <th>Issue</th>
                <th>Blocking</th>
                <th>Status</th>
                <th>Assigned To</th>
                <th>Reported / Resolved</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${data.items.map((m) => `
                <tr>
                  <td>
                    <b>${esc(m.classroom?.building)} · ${esc(m.classroom?.roomNumber)}</b>
                    <div class="muted small">Op: ${esc(m.classroom?.operationalStatus)}</div>
                    ${m.flaggedDuringActiveReservation ? '<span class="pill UNDER_MAINTENANCE">Active Reservation Flagged</span>' : ''}
                  </td>
                  <td class="wrap">
                    <b>${esc(m.title)}</b>
                    <div class="muted small">${esc(m.description)}</div>
                    ${m.resolutionNotes ? `<div class="small">Resolution: ${esc(m.resolutionNotes)}</div>` : ''}
                  </td>
                  <td>${m.isBlocking ? '<span class="pill OUT_OF_SERVICE">Blocking</span>' : '<span class="pill GOOD">Non-blocking</span>'}</td>
                  <td><span class="pill ${m.status}">${esc(m.status)}</span></td>
                  <td>${esc(m.assignedTo ?? '—')}</td>
                  <td>
                    <div>${esc(new Date(m.reportedAt).toLocaleString())}</div>
                    <div class="muted small">By: ${esc(m.reportedBy?.fullName ?? '—')}</div>
                    ${m.resolvedAt ? `<div class="muted small">Resolved: ${esc(new Date(m.resolvedAt).toLocaleString())}</div>` : ''}
                  </td>
                  <td>
                    <div class="row">
                      <button class="btn sm" data-act="edit-maint" data-id="${esc(m.id)}">Update</button>
                      ${m.status === 'RESOLVED' && m.classroom?.operationalStatus === 'UNDER_MAINTENANCE' ? `<button class="btn sm primary" data-act="restore-room" data-cid="${esc(m.classroomId)}">Restore Room</button>` : ''}
                    </div>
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
      const data = await api('/equipment-reports', {
        query: {
          classroomId: filterState.classroomId || undefined,
          status: filterState.status || undefined,
          page,
          limit: 20
        }
      });
      reportItems = data.items;
      const pg = data.pagination;
      if (!data.items.length) {
        root.innerHTML = '<div class="state panel">No equipment reports found.</div>';
        return;
      }
      root.innerHTML = `
        <div class="panel tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Classroom</th>
                <th>Equipment &amp; Issue</th>
                <th>Reported By</th>
                <th>Status</th>
                <th>Admin Notes</th>
                ${user.role === 'ADMIN' ? '<th>Actions</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${data.items.map((r) => `
                <tr>
                  <td><b>${esc(r.classroom?.building)} · ${esc(r.classroom?.roomNumber)}</b></td>
                  <td class="wrap">
                    <b>${esc(r.equipmentItem)}</b> (${esc(r.issueType)})
                    <div class="muted small">${esc(r.description)}</div>
                  </td>
                  <td>${esc(r.reportedBy?.fullName ?? '—')}<div class="muted small">${esc(new Date(r.createdAt).toLocaleString())}</div></td>
                  <td><span class="pill ${r.status}">${esc(r.status)}</span></td>
                  <td class="wrap">
                    <div>${esc(r.adminNotes ?? '—')}</div>
                    ${r.reviewedBy?.fullName || r.reviewedAt ? `<div class="muted small">Reviewed${r.reviewedBy?.fullName ? ` by ${esc(r.reviewedBy.fullName)}` : ''}${r.reviewedAt ? ` · ${esc(new Date(r.reviewedAt).toLocaleString())}` : ''}</div>` : ''}
                  </td>
                  ${user.role === 'ADMIN' ? `<td><button class="btn sm" data-act="review-report" data-id="${esc(r.id)}">Review</button></td>` : ''}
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
  filterState = { classroomId: '', status: '', isBlocking: '' };
  page = 1;
  renderTabs();
  renderFilters();
  load();
});

root.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'edit-maint') {
    const id = Number(btn.dataset.id);
    const m = maintItems.find((x) => x.id === id);
    if (!m) return;
    activeMaintId = id;
    document.getElementById('editMaintTarget').textContent = `${m.classroom?.building} · ${m.classroom?.roomNumber} — ${m.title}`;
    editMaintForm.elements.status.value = m.status;
    editMaintForm.elements.assignedTo.value = m.assignedTo ?? '';
    editMaintForm.elements.resolutionNotes.value = m.resolutionNotes ?? '';
    editMaintForm.elements.isBlocking.checked = Boolean(m.isBlocking);
    editMaintForm.elements.reason.value = '';
    editMaintErr.hidden = true;
    editMaintDlg.showModal();
  }
  if (act === 'restore-room') {
    const cid = Number(btn.dataset.cid);
    if (!confirm('Restore this classroom to OPERATIONAL service?')) return;
    try {
      await api(`/classrooms/${encodeURIComponent(cid)}/status`, {
        method: 'PATCH',
        body: { operationalStatus: 'OPERATIONAL', reason: 'Restored after maintenance resolution' }
      });
      toast('Classroom restored to OPERATIONAL.');
      await loadClassrooms();
      load();
    } catch (err) {
      toast(errText(err), true);
    }
  }
  if (act === 'review-report') {
    const id = Number(btn.dataset.id);
    const r = reportItems.find((x) => x.id === id);
    if (!r) return;
    activeReportId = id;
    document.getElementById('reviewReportTarget').textContent = `${r.classroom?.building} · ${r.classroom?.roomNumber} — ${r.equipmentItem} (${r.issueType})`;
    reviewReportForm.elements.status.value = r.status;
    reviewReportForm.elements.adminNotes.value = r.adminNotes ?? '';
    reviewReportErr.hidden = true;
    reviewReportDlg.showModal();
  }
});

document.getElementById('createMaintCancel').addEventListener('click', () => createMaintDlg.close());
document.getElementById('editMaintCancel').addEventListener('click', () => editMaintDlg.close());
document.getElementById('createReportCancel').addEventListener('click', () => createReportDlg.close());
document.getElementById('reviewReportCancel').addEventListener('click', () => reviewReportDlg.close());

createMaintForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  createMaintErr.hidden = true;
  const els = createMaintForm.elements;
  try {
    const res = await api('/maintenance', {
      method: 'POST',
      body: {
        classroomId: Number(els.classroomId.value),
        title: els.title.value.trim(),
        description: els.description.value.trim(),
        assignedTo: els.assignedTo.value.trim() || null,
        status: els.status.value,
        isBlocking: els.isBlocking.checked
      }
    });
    createMaintDlg.close();
    createMaintForm.reset();
    toast(
      res.maintenanceRecord?.flaggedDuringActiveReservation
        ? 'Maintenance logged. Active reservation was preserved and flagged!'
        : 'Maintenance record created.'
    );
    await loadClassrooms();
    load();
  } catch (err) {
    createMaintErr.textContent = errText(err);
    createMaintErr.hidden = false;
  }
});

editMaintForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  editMaintErr.hidden = true;
  const els = editMaintForm.elements;
  try {
    await api(`/maintenance/${encodeURIComponent(activeMaintId)}`, {
      method: 'PATCH',
      body: {
        status: els.status.value,
        assignedTo: els.assignedTo.value.trim() || null,
        resolutionNotes: els.resolutionNotes.value.trim() || null,
        isBlocking: els.isBlocking.checked,
        reason: els.reason.value.trim() || undefined
      }
    });
    editMaintDlg.close();
    toast('Maintenance record updated.');
    await loadClassrooms();
    load();
  } catch (err) {
    editMaintErr.textContent = errText(err);
    editMaintErr.hidden = false;
  }
});

createReportForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  createReportErr.hidden = true;
  const els = createReportForm.elements;
  try {
    await api('/equipment-reports', {
      method: 'POST',
      body: {
        classroomId: Number(els.classroomId.value),
        equipmentItem: els.equipmentItem.value.trim(),
        issueType: els.issueType.value,
        description: els.description.value.trim()
      }
    });
    createReportDlg.close();
    createReportForm.reset();
    toast('Equipment report submitted.');
    load();
  } catch (err) {
    createReportErr.textContent = errText(err);
    createReportErr.hidden = false;
  }
});

reviewReportForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  reviewReportErr.hidden = true;
  const els = reviewReportForm.elements;
  try {
    await api(`/equipment-reports/${encodeURIComponent(activeReportId)}`, {
      method: 'PATCH',
      body: {
        status: els.status.value,
        adminNotes: els.adminNotes.value.trim() || null
      }
    });
    reviewReportDlg.close();
    toast('Equipment report updated.');
    load();
  } catch (err) {
    reviewReportErr.textContent = errText(err);
    reviewReportErr.hidden = false;
  }
});

mountShell('maintenance.html')
  .then(async (u) => {
    user = u;
    tab = user.role === 'ADMIN' ? 'maintenance' : 'reports';
    await loadClassrooms();
    if (user.role === 'ADMIN') {
      headActions.innerHTML = `
        <button class="btn primary" id="newMaintBtn" type="button">+ Log Maintenance</button>
        <button class="btn" id="newReportBtn" type="button">+ Report Equipment Issue</button>
      `;
      document.getElementById('newMaintBtn').addEventListener('click', () => {
        createMaintForm.reset();
        createMaintForm.elements.isBlocking.checked = true;
        createMaintErr.hidden = true;
        createMaintDlg.showModal();
      });
    } else {
      headActions.innerHTML = '<button class="btn primary" id="newReportBtn" type="button">+ Report Equipment Issue</button>';
    }
    document.getElementById('newReportBtn').addEventListener('click', () => {
      createReportForm.reset();
      createReportErr.hidden = true;
      createReportDlg.showModal();
    });
    renderTabs();
    renderFilters();
    load();
  })
  .catch((e) => {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}</div>`;
  });
