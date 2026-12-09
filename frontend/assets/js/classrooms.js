import { api, errText } from './api.js';
import { getDemoMode, mountShell, startDemoSession } from './layout.js';
import { esc, LBL, toast } from './ui.js';

const root = document.getElementById('root');
const headActions = document.getElementById('headActions');
const filterForm = document.getElementById('filterForm');
const roomDlg = document.getElementById('roomDlg');
const roomForm = document.getElementById('roomForm');
const roomErr = document.getElementById('roomErr');
const statusDlg = document.getElementById('statusDlg');
const statusForm = document.getElementById('statusForm');
const statusErr = document.getElementById('statusErr');
const detailDlg = document.getElementById('detailDlg');
const detailContent = document.getElementById('detailContent');
const reserveDlg = document.getElementById('reserveDlg');
const reserveForm = document.getElementById('reserveForm');
const reserveErr = document.getElementById('reserveErr');

let user = null;
let demoEnabled = false;
const roomEndpoint = () => (user ? '/classrooms' : '/public/classrooms');
let page = 1;
let editingId = null;
let statusTargetId = null;
let reserveTargetId = null;
let currentItems = [];

function getFilters() {
  const fd = new FormData(filterForm);
  const query = { page, limit: 20 };
  for (const [k, v] of fd.entries()) {
    const trimmed = String(v).trim();
    if (trimmed !== '') query[k] = trimmed;
  }
  return query;
}

async function load() {
  root.innerHTML = '<div class="state">Loading classrooms…</div>';
  try {
    const data = await api(roomEndpoint(), { query: getFilters() });
    currentItems = data.items;
    const pg = data.pagination;
    const isAdmin = user?.role === 'ADMIN';
    const isTeacher = user?.role === 'TEACHER';

    if (!data.items.length) {
      root.innerHTML = '<div class="state panel">No classrooms match the selected filters.</div>';
      return;
    }

    root.innerHTML = `
      <div class="panel tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>Building / Room</th>
              <th>Floor</th>
              <th>Capacity / Chairs</th>
              <th>Equipment</th>
              <th>Condition</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.map((c) => `
              <tr>
                <td><b>${esc(c.building)}</b> · ${esc(c.roomNumber)}${c.activeReservationAlert ? ' <span class="pill UNDER_MAINTENANCE">Flagged</span>' : ''}</td>
                <td>${esc(c.floor ?? '—')}</td>
                <td>${esc(c.capacity)} cap / ${esc(c.chairsCount)} chairs</td>
                <td class="wrap">${esc(c.computersCount)} PC · Proj: ${c.hasProjector ? 'Yes' : 'No'} · BB: ${c.hasBlackboard ? 'Yes' : 'No'}</td>
                <td><span class="pill ${c.condition}">${esc(c.condition)}</span></td>
                <td>
                  <span class="pill ${c.computedStatus}">${esc(LBL[c.computedStatus] ?? c.computedStatus)}</span>
                  <div class="muted small">Op: ${esc(c.operationalStatus)}</div>
                </td>
                <td>
                  <div class="row">
                    <button class="btn sm" data-act="view" data-id="${esc(c.id)}" type="button">Details</button>
                    ${isTeacher && c.computedStatus === 'AVAILABLE' ? `<button class="btn sm primary" data-act="reserve" data-id="${esc(c.id)}" type="button">Reserve</button>` : ''}
                    ${isTeacher && c.activeReservation?.teacherId === user.id ? `<button class="btn sm" data-act="release" data-id="${esc(c.id)}" type="button">Release</button>` : ''}
                    ${user ? `<button class="btn sm" data-act="report" data-id="${esc(c.id)}" type="button">Report</button>` : ''}
                    ${isAdmin ? `
                      <button class="btn sm" data-act="edit" data-id="${esc(c.id)}" type="button">Edit</button>
                      <button class="btn sm" data-act="status" data-id="${esc(c.id)}" type="button">Status</button>
                      <button class="btn sm danger" data-act="delete" data-id="${esc(c.id)}" type="button">Delete</button>
                    ` : ''}
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="row">
        <button class="btn" id="prevPage"${pg.page <= 1 ? ' disabled' : ''}>Previous</button>
        <span class="muted small">Page ${pg.page} of ${pg.totalPages} (${pg.total} total)</span>
        <button class="btn" id="nextPage"${pg.page >= pg.totalPages ? ' disabled' : ''}>Next</button>
      </div>
    `;

    document.getElementById('prevPage')?.addEventListener('click', () => { page--; load(); });
    document.getElementById('nextPage')?.addEventListener('click', () => { page++; load(); });
  } catch (e) {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}<br><button class="btn" id="retryBtn">Retry</button></div>`;
    document.getElementById('retryBtn')?.addEventListener('click', load);
  }
}

function openCreateModal() {
  editingId = null;
  document.getElementById('roomDlgTitle').textContent = 'Add Classroom';
  roomForm.reset();
  roomForm.elements.computersCount.value = '0';
  roomForm.elements.hasBlackboard.checked = true;
  roomForm.elements.condition.value = 'GOOD';
  roomErr.hidden = true;
  roomDlg.showModal();
}

function openEditModal(classroom) {
  editingId = classroom.id;
  document.getElementById('roomDlgTitle').textContent = `Edit ${classroom.building} · ${classroom.roomNumber}`;
  roomForm.elements.building.value = classroom.building;
  roomForm.elements.roomNumber.value = classroom.roomNumber;
  roomForm.elements.floor.value = classroom.floor ?? '';
  roomForm.elements.capacity.value = classroom.capacity;
  roomForm.elements.chairsCount.value = classroom.chairsCount;
  roomForm.elements.computersCount.value = classroom.computersCount;
  roomForm.elements.hasProjector.checked = Boolean(classroom.hasProjector);
  roomForm.elements.hasBlackboard.checked = Boolean(classroom.hasBlackboard);
  roomForm.elements.otherEquipment.value = classroom.otherEquipment ?? '';
  roomForm.elements.condition.value = classroom.condition;
  roomErr.hidden = true;
  roomDlg.showModal();
}

function openStatusModal(classroom) {
  statusTargetId = classroom.id;
  document.getElementById('statusTargetLabel').textContent = `${classroom.building} · ${classroom.roomNumber} (Current computed status: ${classroom.computedStatus})`;
  statusForm.elements.operationalStatus.value = classroom.operationalStatus;
  statusForm.elements.reason.value = '';
  statusErr.hidden = true;
  statusDlg.showModal();
}

async function releaseReservationById(reservationId, refreshDetailClassroomId = null) {
  if (!confirm('Release this reservation?')) return;
  try {
    await api(`/reservations/${encodeURIComponent(reservationId)}/release`, { method: 'POST', body: {} });
    toast('Reservation released.');
    await load();
    if (refreshDetailClassroomId && detailDlg.open) {
      await openDetails(refreshDetailClassroomId, false, 'Reservation released.');
    }
  } catch (err) {
    toast(errText(err), true);
  }
}

async function openDetails(id, showReport = false, statusMsg = '') {
  detailContent.innerHTML = '<div class="state">Loading details…</div>';
  if (!detailDlg.open) detailDlg.showModal();
  try {
    const { classroom: c } = await api(`${roomEndpoint()}/${encodeURIComponent(id)}`);
    const isTeacher = user?.role === 'TEACHER';
    const ar = c.activeReservation;
    const mine = ar && user && ar.teacherId === user.id;
    detailContent.innerHTML = `
      <h2>${esc(c.building)} · ${esc(c.roomNumber)}</h2>
      <p><span class="pill ${c.computedStatus}">${esc(LBL[c.computedStatus] ?? c.computedStatus)}</span> <span class="muted small">Operational: ${esc(c.operationalStatus)}</span></p>
      ${statusMsg ? `<p id="detailStatusNotice" class="notice" role="status">${esc(statusMsg)}</p>` : ''}
      <dl>
        <dt>Floor</dt><dd>${esc(c.floor ?? '—')}</dd>
        <dt>Capacity</dt><dd>${esc(c.capacity)}</dd>
        <dt>Chairs</dt><dd>${esc(c.chairsCount)}</dd>
        <dt>Computers</dt><dd>${esc(c.computersCount)}</dd>
        <dt>Projector</dt><dd>${c.hasProjector ? 'Yes' : 'No'}</dd>
        <dt>Blackboard</dt><dd>${c.hasBlackboard ? 'Yes' : 'No'}</dd>
        <dt>Condition</dt><dd>${esc(c.condition)}</dd>
        <dt>Other equipment</dt><dd>${esc(c.otherEquipment ?? '—')}</dd>
        ${Array.isArray(c.openMaintenanceRecords) ? `<dt>Open maintenance</dt><dd>${c.openMaintenanceRecords.length}</dd>` : ''}
        ${Array.isArray(c.openEquipmentReports) ? `<dt>Open equipment reports</dt><dd>${c.openEquipmentReports.length}</dd>` : ''}
      </dl>
      ${ar ? `<p class="small">Reserved since ${esc(new Date(ar.reservedAt).toLocaleString())}${ar.teacher ? ` by ${esc(ar.teacher.fullName)}` : ''}.</p>` : ''}
      ${c.activeReservationAlert ? '<p class="notice">Active reservation flagged by backend (see Maintenance / Reservations).</p>' : ''}
      <div class="row">
        ${isTeacher && c.computedStatus === 'AVAILABLE' ? `<button class="btn primary" type="button" id="detailReserve">Reserve</button>` : ''}
        ${isTeacher && mine ? `<button class="btn" type="button" id="detailRelease">Release my reservation</button>` : ''}
        ${user ? `<button class="btn" type="button" id="detailReportBtn">Report equipment problem</button>` : `${demoEnabled ? '<button class="btn" type="button" id="detailDemoTeacher">Try as Teacher (Demo)</button>' : ''}<a class="btn primary" href="login.html">Sign in to reserve or report</a>`}
        <a class="btn primary" href="campus-explorer.html?classroomId=${encodeURIComponent(c.id)}">Open in Campus Explorer</a>
        <a class="btn" href="classroom-interiors.html?classroomId=${encodeURIComponent(c.id)}">View 3D Interior</a>
        <button class="btn" type="button" id="closeDetail">Close</button>
      </div>
      ${user ? `<form id="detailRep"${showReport ? '' : ' hidden'}>
        <label>Equipment item *<input name="equipmentItem" required minlength="2" maxlength="100"></label>
        <label>Issue *<select name="issueType"><option>DAMAGED</option><option>MISSING</option><option>MALFUNCTIONING</option><option>OTHER</option></select></label>
        <label>Description *<textarea name="description" required minlength="5" maxlength="2000" rows="3"></textarea></label>
        <p id="detailRepErr" class="error small" role="alert" hidden></p>
        <button class="btn primary" type="submit">Submit report</button>
      </form>` : ''}
    `;
    document.getElementById('closeDetail')?.addEventListener('click', () => detailDlg.close());
    document.getElementById('detailDemoTeacher')?.addEventListener('click', () => {
      startDemoSession('TEACHER').then(() => location.reload()).catch((err) => toast(errText(err), true));
    });
    document.getElementById('detailReserve')?.addEventListener('click', () => {
      reserveTargetId = c.id;
      document.getElementById('reserveTargetLabel').textContent = `${c.building} · ${c.roomNumber} (Capacity ${c.capacity})`;
      reserveForm.reset();
      reserveErr.hidden = true;
      reserveDlg.showModal();
    });
    document.getElementById('detailRelease')?.addEventListener('click', () => {
      releaseReservationById(ar.id, c.id);
    });
    document.getElementById('detailReportBtn')?.addEventListener('click', () => {
      const f = document.getElementById('detailRep');
      f.hidden = !f.hidden;
    });
    document.getElementById('detailRep')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const errEl = document.getElementById('detailRepErr');
      errEl.hidden = true;
      try {
        await api('/equipment-reports', {
          method: 'POST',
          body: {
            classroomId: c.id,
            equipmentItem: f.equipmentItem.value.trim(),
            issueType: f.issueType.value,
            description: f.description.value.trim()
          }
        });
        toast('Equipment report submitted.');
        await load();
        await openDetails(c.id, false, 'Equipment report submitted.');
      } catch (err) {
        errEl.textContent = errText(err);
        errEl.hidden = false;
      }
    });
  } catch (e) {
    detailContent.innerHTML = `<p class="error">${esc(errText(e))}</p><button class="btn" type="button" id="closeDetail">Close</button>`;
    document.getElementById('closeDetail')?.addEventListener('click', () => detailDlg.close());
    document.getElementById('detailDemoTeacher')?.addEventListener('click', () => {
      startDemoSession('TEACHER').then(() => location.reload()).catch((err) => toast(errText(err), true));
    });
  }
}

filterForm.addEventListener('submit', (e) => {
  e.preventDefault();
  page = 1;
  load();
});

document.getElementById('resetFilters').addEventListener('click', () => {
  filterForm.reset();
  page = 1;
  load();
});

root.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const id = Number(btn.dataset.id);
  const classroom = currentItems.find((x) => x.id === id);
  if (act === 'view') return openDetails(id);
  if (act === 'report') return openDetails(id, true);
  if (act === 'release' && classroom?.activeReservation) return releaseReservationById(classroom.activeReservation.id);
  if (act === 'edit' && classroom) return openEditModal(classroom);
  if (act === 'status' && classroom) return openStatusModal(classroom);
  if (act === 'reserve' && classroom) {
    reserveTargetId = id;
    document.getElementById('reserveTargetLabel').textContent = `${classroom.building} · ${classroom.roomNumber} (Capacity ${classroom.capacity})`;
    reserveForm.reset();
    reserveErr.hidden = true;
    reserveDlg.showModal();
  }
  if (act === 'delete' && classroom) {
    if (!confirm(`Delete classroom ${classroom.building} · ${classroom.roomNumber}?`)) return;
    try {
      await api(`/classrooms/${encodeURIComponent(id)}`, { method: 'DELETE', body: {} });
      toast('Classroom deleted.');
      load();
    } catch (err) {
      toast(errText(err), true);
    }
  }
});

document.getElementById('roomCancel').addEventListener('click', () => roomDlg.close());
document.getElementById('statusCancel').addEventListener('click', () => statusDlg.close());
document.getElementById('reserveCancel').addEventListener('click', () => reserveDlg.close());

reserveForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  reserveErr.hidden = true;
  const notes = reserveForm.elements.notes.value.trim() || null;
  try {
    await api('/reservations', { method: 'POST', body: { classroomId: reserveTargetId, notes } });
    reserveDlg.close();
    toast('Classroom reserved.');
    await load();
    if (detailDlg.open) await openDetails(reserveTargetId, false, 'Classroom reserved.');
  } catch (err) {
    reserveErr.textContent = errText(err);
    reserveErr.hidden = false;
    if (err.status === 409) load();
  }
});

roomForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  roomErr.hidden = true;
  const els = roomForm.elements;
  const payload = {
    building: els.building.value.trim(),
    roomNumber: els.roomNumber.value.trim(),
    floor: els.floor.value.trim() || null,
    capacity: Number(els.capacity.value),
    chairsCount: Number(els.chairsCount.value),
    computersCount: Number(els.computersCount.value || 0),
    hasProjector: els.hasProjector.checked,
    hasBlackboard: els.hasBlackboard.checked,
    otherEquipment: els.otherEquipment.value.trim() || null,
    condition: els.condition.value
  };
  try {
    if (editingId) {
      await api(`/classrooms/${encodeURIComponent(editingId)}`, { method: 'PATCH', body: payload });
      toast('Classroom updated.');
    } else {
      await api('/classrooms', { method: 'POST', body: payload });
      toast('Classroom created.');
    }
    roomDlg.close();
    load();
  } catch (err) {
    roomErr.textContent = errText(err);
    roomErr.hidden = false;
  }
});

statusForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  statusErr.hidden = true;
  const els = statusForm.elements;
  try {
    await api(`/classrooms/${encodeURIComponent(statusTargetId)}/status`, {
      method: 'PATCH',
      body: {
        operationalStatus: els.operationalStatus.value,
        reason: els.reason.value.trim() || undefined
      }
    });
    statusDlg.close();
    toast('Classroom operational status updated.');
    load();
  } catch (err) {
    statusErr.textContent = errText(err);
    statusErr.hidden = false;
  }
});

Promise.all([mountShell('classrooms.html', { allowGuest: true }), getDemoMode()])
  .then(([u, demo]) => {
    user = u;
    demoEnabled = demo;
    if (user?.role === 'ADMIN') {
      headActions.innerHTML = '<button class="btn primary" id="addRoomBtn" type="button">+ Add Classroom</button>';
      document.getElementById('addRoomBtn').addEventListener('click', openCreateModal);
    } else if (!user) {
      headActions.innerHTML = `${demoEnabled ? '<button class="btn" id="seedDemoBtn" type="button">Try as Teacher (Demo)</button>' : ''}<a class="btn primary" href="login.html">Sign in</a>`;
      document.getElementById('seedDemoBtn')?.addEventListener('click', () => {
        startDemoSession('TEACHER').then(() => location.reload()).catch((err) => toast(errText(err), true));
      });
    }
    load();
  })
  .catch((e) => {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}</div>`;
  });
