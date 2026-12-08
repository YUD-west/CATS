import { api, errText, fetchAllClassrooms } from './api.js';
import { mountShell } from './layout.js';
import { esc, toast } from './ui.js';

const root = document.getElementById('root');
const filtersPanel = document.getElementById('filtersPanel');
const dlg = document.getElementById('dlg');
const detDlg = document.getElementById('detDlg');
const detContent = document.getElementById('detContent');

let user = null;
let page = 1;
let target = null;
let classrooms = [];
let teachers = [];
let filters = { status: 'ACTIVE', classroomId: '', teacherId: '' };

const when = (v) => (v ? new Date(v).toLocaleString() : '—');

async function loadLookups() {
  classrooms = await fetchAllClassrooms();
  if (user.role === 'ADMIN') {
    const res = await api('/users');
    teachers = res.users.filter((u) => u.role === 'TEACHER');
  }
}

function renderFilters() {
  const adm = user.role === 'ADMIN';
  const roomOpts = classrooms
    .map((c) => `<option value="${esc(c.id)}"${String(c.id) === filters.classroomId ? ' selected' : ''}>${esc(c.building)} · ${esc(c.roomNumber)}</option>`)
    .join('');
  const teacherOpts = teachers
    .map((t) => `<option value="${esc(t.id)}"${String(t.id) === filters.teacherId ? ' selected' : ''}>${esc(t.fullName)}</option>`)
    .join('');

  filtersPanel.innerHTML = `
    <form id="resFilterForm" class="filter-bar">
      <label>Status
        <select id="st" name="status">
          <option value=""${filters.status === '' ? ' selected' : ''}>All</option>
          ${['ACTIVE', 'RELEASED', 'CANCELLED'].map((s) => `<option value="${s}"${s === filters.status ? ' selected' : ''}>${s}</option>`).join('')}
        </select>
      </label>
      <label>Classroom
        <select id="filterClassroom" name="classroomId"><option value="">All</option>${roomOpts}</select>
      </label>
      ${adm ? `<label>Teacher<select id="filterTeacher" name="teacherId"><option value="">All</option>${teacherOpts}</select></label>` : ''}
      <div class="row">
        <button class="btn primary" type="submit">Apply</button>
        <button class="btn" type="button" id="resetResFilters">Reset</button>
      </div>
    </form>
  `;

  const applyFromForm = () => {
    const f = document.getElementById('resFilterForm');
    filters.status = f.elements.status.value;
    filters.classroomId = f.elements.classroomId.value;
    filters.teacherId = f.elements.teacherId ? f.elements.teacherId.value : '';
    page = 1;
    load();
  };

  document.getElementById('resFilterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    applyFromForm();
  });
  document.getElementById('st').addEventListener('change', applyFromForm);
  document.getElementById('resetResFilters').addEventListener('click', () => {
    filters = { status: 'ACTIVE', classroomId: '', teacherId: '' };
    page = 1;
    renderFilters();
    load();
  });
}

async function load() {
  root.innerHTML = '<div class="state">Loading…</div>';
  try {
    const query = { page, limit: 20 };
    if (filters.status) query.status = filters.status;
    if (filters.classroomId) query.classroomId = filters.classroomId;
    if (filters.teacherId) query.teacherId = filters.teacherId;

    const d = await api('/reservations', { query });
    const pg = d.pagination;
    const adm = user.role === 'ADMIN';
    const showOutcome = filters.status !== 'ACTIVE';

    if (!d.items.length) {
      const label = filters.status ? filters.status.toLowerCase() + ' ' : '';
      root.innerHTML = `<div class="state panel">No ${esc(label)}reservations match these filters.</div>`;
      return;
    }

    root.innerHTML = `
      <div class="panel tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>Room</th>
              ${adm ? '<th>Teacher</th>' : ''}
              <th>Status</th>
              <th>Reserved</th>
              <th>Notes</th>
              ${showOutcome ? '<th>Released / Intervention</th>' : ''}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${d.items.map((r) => `
              <tr>
                <td><b>${esc(r.classroom ? `${r.classroom.building} · ${r.classroom.roomNumber}` : r.classroomId)}</b></td>
                ${adm ? `<td>${esc(r.teacher?.fullName ?? r.teacherId)}</td>` : ''}
                <td><span class="pill ${r.status}">${esc(r.status)}</span></td>
                <td>${esc(when(r.reservedAt))}</td>
                <td class="wrap">${esc(r.notes || '—')}</td>
                ${showOutcome ? `
                  <td class="wrap">
                    <div>${esc(when(r.releasedAt))}</div>
                    ${r.interventionReason ? `<div class="error small">Intervention${r.intervenedBy?.fullName ? ` by ${esc(r.intervenedBy.fullName)}` : ''}: ${esc(r.interventionReason)}</div>` : ''}
                  </td>
                ` : ''}
                <td>
                  <div class="row">
                    <button class="btn sm" data-det="${esc(r.id)}" type="button">Details</button>
                    ${r.status === 'ACTIVE' ? (adm
                      ? `<button class="btn sm" data-int="${esc(r.id)}" type="button">Intervene</button>`
                      : `<button class="btn sm" data-rel="${esc(r.id)}" type="button">Release</button>`) : ''}
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="row">
        <button class="btn" id="pv" type="button"${pg.page <= 1 ? ' disabled' : ''}>Previous</button>
        <span class="muted small">Page ${pg.page} of ${pg.totalPages || 1}</span>
        <button class="btn" id="nx" type="button"${pg.page >= pg.totalPages ? ' disabled' : ''}>Next</button>
      </div>
    `;

    document.getElementById('pv')?.addEventListener('click', () => { page--; load(); });
    document.getElementById('nx')?.addEventListener('click', () => { page++; load(); });
  } catch (e) {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}<br><button class="btn" id="retry" type="button">Retry</button></div>`;
    document.getElementById('retry')?.addEventListener('click', load);
  }
}

async function openReservationDetails(id) {
  detContent.innerHTML = '<div class="state">Loading reservation details…</div>';
  detDlg.showModal();
  try {
    const { reservation: r } = await api(`/reservations/${encodeURIComponent(id)}`);
    const roomLabel = r.classroom ? `${r.classroom.building} · ${r.classroom.roomNumber}` : `Classroom #${r.classroomId}`;
    detContent.innerHTML = `
      <h2>Reservation #${esc(r.id)}</h2>
      <p><span class="pill ${r.status}">${esc(r.status)}</span></p>
      <dl>
        <dt>Classroom</dt><dd>${esc(roomLabel)}</dd>
        <dt>Floor</dt><dd>${esc(r.classroom?.floor ?? '—')}</dd>
        <dt>Classroom Operational</dt><dd>${esc(r.classroom?.operationalStatus ?? '—')}</dd>
        <dt>Teacher</dt><dd>${esc(r.teacher?.fullName ?? r.teacherId)}</dd>
        <dt>Email</dt><dd>${esc(r.teacher?.email ?? '—')}</dd>
        <dt>Department</dt><dd>${esc(r.teacher?.department ?? '—')}</dd>
        <dt>Reserved At</dt><dd>${esc(when(r.reservedAt))}</dd>
        <dt>Released / Cancelled At</dt><dd>${esc(when(r.releasedAt))}</dd>
        <dt>Notes</dt><dd>${esc(r.notes || '—')}</dd>
        ${r.interventionReason ? `<dt>Intervened By</dt><dd>${esc(r.intervenedBy?.fullName ?? r.intervenedById ?? 'Admin')}${r.intervenedBy?.email ? ` (${esc(r.intervenedBy.email)})` : ''}</dd>` : ''}
        ${r.interventionReason ? `<dt>Intervention Reason</dt><dd>${esc(r.interventionReason)}</dd>` : ''}
      </dl>
      <div class="row">
        ${r.classroom?.id ? `<a class="btn primary" href="campus-explorer.html?classroomId=${encodeURIComponent(r.classroom.id)}">Open in Campus Explorer</a><a class="btn" href="classroom-interiors.html?classroomId=${encodeURIComponent(r.classroom.id)}">View 3D Interior</a>` : ''}
        <button class="btn" type="button" id="detClose">Close</button>
      </div>
    `;
    document.getElementById('detClose').addEventListener('click', () => detDlg.close());
  } catch (e) {
    detContent.innerHTML = `<p class="error">${esc(errText(e))}</p><button class="btn" type="button" id="detClose">Close</button>`;
    document.getElementById('detClose').addEventListener('click', () => detDlg.close());
  }
}

root.addEventListener('click', async (e) => {
  const detBtn = e.target.closest('[data-det]');
  const relBtn = e.target.closest('[data-rel]');
  const intBtn = e.target.closest('[data-int]');
  if (detBtn) {
    openReservationDetails(detBtn.dataset.det);
    return;
  }
  const intId = intBtn?.dataset.int;
  const rel = relBtn?.dataset.rel;
  if (intId) {
    target = intId;
    document.getElementById('reason').value = '';
    document.getElementById('ierr').hidden = true;
    dlg.showModal();
  }
  if (rel && confirm('Release this reservation?')) {
    try {
      await api(`/reservations/${encodeURIComponent(rel)}/release`, { method: 'POST', body: {} });
      toast('Reservation released.');
    } catch (x) {
      toast(errText(x), true);
    }
    load();
  }
});

document.getElementById('no').onclick = () => dlg.close();
document.getElementById('intf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const reason = document.getElementById('reason').value.trim();
  const err = document.getElementById('ierr');
  if (reason.length < 5) {
    err.textContent = 'A reason of at least 5 characters is required.';
    err.hidden = false;
    return;
  }
  try {
    await api(`/reservations/${encodeURIComponent(target)}/intervene`, { method: 'POST', body: { reason } });
    dlg.close();
    toast('Reservation cancelled.');
    load();
  } catch (x) {
    err.textContent = errText(x);
    err.hidden = false;
  }
});

mountShell('reservations.html')
  .then(async (u) => {
    user = u;
    await loadLookups();
    renderFilters();
    load();
  })
  .catch((e) => {
    root.innerHTML = `<div class="state error panel">${esc(errText(e))}</div>`;
  });
