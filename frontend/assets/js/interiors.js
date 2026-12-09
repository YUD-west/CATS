import { api, errText, fetchAllClassrooms } from './api.js';
import { getDemoMode, mountShell, startDemoSession } from './layout.js';
import { esc, toast, LBL, readPositiveIntParam } from './ui.js';
import { LAYOUT, floorLabel, parseFloorNumber } from './campusLayout.js';

const $ = (s) => document.querySelector(s);
const VIEWS = [['default', 'Overview'], ['front', 'Front wall'], ['back', 'Back wall'], ['windows', 'Window wall'], ['computers', 'Computer desks'], ['projector', 'Projector']];
const SAMPLE_PREVIEW_ROOM = {
  id: 0,
  roomNumber: 'G-101 (Sample)',
  building: 'Academic Block A',
  floor: '0',
  capacity: 45,
  chairsCount: 45,
  computersCount: 6,
  hasProjector: true,
  hasBlackboard: true,
  otherEquipment: 'Sample interior preview — sign in as Admin or enable DEMO_MODE to seed classrooms',
  condition: 'GOOD',
  operationalStatus: 'OPERATIONAL',
  computedStatus: 'AVAILABLE'
};
let user = null, demoEnabled = false, rooms = [], bld = null, cur = null, viewer = null, stats = null, pop = '', selectSeq = 0;
const roomEndpoint = () => (user ? '/classrooms' : '/public/classrooms');

async function loadRooms() {
  rooms = await fetchAllClassrooms({}, roomEndpoint());
}
const floorRank = (f) => parseFloorNumber(f) ?? 999;
const order = () => rooms.filter((r) => r.building === bld).sort((a, b) => (floorRank(a.floor) - floorRank(b.floor)) || String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true }));
const groups = () => { const m = new Map(); order().forEach((r) => { const k = r.floor ?? '—'; (m.get(k) ?? m.set(k, []).get(k)).push(r); }); return [...m]; };
const flabel = (f) => {
  if (f === '—') return 'No floor recorded';
  const n = parseFloorNumber(f);
  return n !== null ? floorLabel(n - LAYOUT.floorBase) : `Floor ${esc(f)}`;
};

function renderList() {
  $('#list').innerHTML = groups().map(([f, rs]) => `<h3>${flabel(f)}</h3><ul class="rooms">${rs.map((r) => `<li><button class="room ${r.id === cur?.id ? 'sel' : ''}" data-id="${esc(r.id)}" type="button"><i class="dot ${r.computedStatus}"></i><b>${esc(r.roomNumber)}</b><span>cap ${esc(r.capacity)}</span><em>${LBL[r.computedStatus] ?? esc(r.computedStatus)}</em></button></li>`).join('')}</ul>`).join('');
}

function renderInfo() {
  const c = cur, el = $('#info'); if (!c) { el.innerHTML = '<p class="muted">Select a room.</p>'; return; }
  const ar = c.activeReservation, mine = ar && user && ar.teacherId === user.id, teacher = user?.role === 'TEACHER', act = [];
  if (teacher && c.computedStatus === 'AVAILABLE') {
    act.push('<label class="small">Reservation notes (optional)<input id="resNotes" maxlength="1000" placeholder="Course or purpose (optional)"></label>');
    act.push('<button class="btn primary" data-act="reserve" type="button">Reserve this classroom</button>');
  }
  if (teacher && mine) act.push('<button class="btn" data-act="release" type="button">Release my reservation</button>');
  if (teacher && !mine && c.computedStatus !== 'AVAILABLE') {
    act.push(`<p class="muted small">Cannot be reserved: ${esc(LBL[c.computedStatus] ?? c.computedStatus)}.</p>`);
  }
  if (user && !teacher) {
    act.push('<p class="muted small">Administrators cannot reserve classrooms. Use <a href="reservations.html">Reservations</a> to intervene or <a href="maintenance.html">Maintenance</a> to log repairs.</p>');
  }
  if (!user) {
    act.push('<p class="muted small">Public read-only view. Sign in as a Teacher or Administrator to reserve or report issues.</p>');
  }
  const guestAuthBtns = !user
    ? `${demoEnabled ? '<button class="btn" data-act="demo-teacher" type="button">Try as Teacher (Demo)</button>' : ''}<a class="btn primary" href="login.html">Sign in</a>`
    : '<button class="btn" data-act="report" type="button">Report equipment problem</button>';
  el.innerHTML = `<h2>Room ${esc(c.roomNumber)}</h2><p class="muted small">${esc(c.building)} · ${flabel(c.floor ?? '—')}</p>
    <p><span class="pill ${c.computedStatus}">${LBL[c.computedStatus] ?? esc(c.computedStatus)}</span> <span class="muted small">Operational: ${esc(c.operationalStatus)}</span></p>
    ${c.id === 0 ? '<div class="notice">No classrooms exist in the database yet — displaying an illustrative Woliso classroom 3D preview.</div>' : ''}
    ${c.activeReservationAlert ? '<div class="notice warn">Active reservation flagged by backend (see <a href="maintenance.html">Maintenance</a> / <a href="reservations.html">Reservations</a>).</div>' : ''}
    <dl class="facts">
      <dt>Capacity</dt><dd>${esc(c.capacity)}</dd>
      <dt>Chairs</dt><dd>${esc(c.chairsCount)}</dd>
      <dt>Computers</dt><dd>${esc(c.computersCount)}</dd>
      <dt>Projector</dt><dd>${c.hasProjector ? 'Yes' : 'No'}</dd>
      <dt>Blackboard</dt><dd>${c.hasBlackboard ? 'Yes' : 'No'}</dd>
      <dt>Condition</dt><dd>${esc(c.condition)}</dd>
      ${c.otherEquipment ? `<dt>Other</dt><dd>${esc(c.otherEquipment)}</dd>` : ''}
      ${Array.isArray(c.openMaintenanceRecords) ? `<dt>Open maintenance</dt><dd>${c.openMaintenanceRecords.length}</dd>` : ''}
      ${Array.isArray(c.openEquipmentReports) ? `<dt>Open equipment reports</dt><dd>${c.openEquipmentReports.length}</dd>` : ''}
    </dl>
    ${ar ? `<p class="small">Reserved${ar.teacher?.fullName ? ' by ' + esc(ar.teacher.fullName) : mine ? ' by you' : ''}${ar.reservedAt ? ` since ${esc(new Date(ar.reservedAt).toLocaleString())}` : ''}.</p>` : ''}
    <div class="actions">${c.id === 0 && demoEnabled ? '<button class="btn primary" data-act="demo-teacher" type="button">Try as Teacher & Seed Demo</button><a class="btn" href="login.html">Sign in</a>' : guestAuthBtns}</div>
    ${user ? `<form id="rep" hidden>
      <label>Equipment item<input name="equipmentItem" required minlength="2" maxlength="100"></label>
      <label>Issue<select name="issueType"><option>DAMAGED</option><option>MISSING</option><option>MALFUNCTIONING</option><option>OTHER</option></select></label>
      <label>Description<textarea name="description" required minlength="5" maxlength="2000" rows="3"></textarea></label>
      <button class="btn primary" type="submit">Submit report</button>
    </form>` : ''}`;
}

function renderHud() {
  if (!viewer || !cur) return; const c = cur;
  const canReserve = user?.role === 'TEACHER' && c.computedStatus === 'AVAILABLE';
  const note = `<div class="hud-pop hud-note small">Provisional interior modelled on your two photos (same template for all rooms). From this room's record: ${stats.chairsShown}/${esc(c.chairsCount)} chairs, ${stats.pcShown}/${esc(c.computersCount)} computers, projector ${c.hasProjector ? 'yes, RGB cable to the teacher PC' : 'no'}, board ${c.hasBlackboard ? 'yes' : 'no'}. Model limit: ${stats.chairsMax} chairs, ${stats.pcMax} computers.</div>`;
  const chips = `<div class="hud-pop hud-rooms">${groups().map(([f, rs]) => `<div class="hud-floor"><span>${flabel(f)}</span>${rs.map((r) => `<button class="chip ${r.id === c.id ? 'on' : ''}" data-room="${esc(r.id)}" type="button"><i class="dot ${r.computedStatus}"></i>${esc(r.roomNumber)}</button>`).join('')}</div>`).join('')}</div>`;
  $('#hud').innerHTML = `<div class="hud-top"><b>Room ${esc(c.roomNumber)}</b><span class="small">${flabel(c.floor ?? '—')}</span><span class="pill ${c.computedStatus}">${LBL[c.computedStatus] ?? esc(c.computedStatus)}</span>
    <button class="btn" data-hud="prev" aria-label="Previous room" type="button">‹</button><button class="btn" data-hud="next" aria-label="Next room" type="button">›</button><button class="btn" data-hud="rooms" type="button">Rooms ▾</button><button class="btn" data-hud="info" aria-label="About this model" type="button">ⓘ</button>${canReserve ? '<button class="btn primary" data-hud="reserve" type="button">Reserve</button>' : ''}</div>
    ${pop === 'info' ? note : pop === 'rooms' ? chips : ''}
    <div class="hud-views">${VIEWS.map(([k, l]) => `<button class="btn" data-view="${k}" type="button">${l}</button>`).join('')}<button class="btn" data-hud="cut" type="button">${viewer.cutaway ? 'Show ceiling' : 'Hide ceiling'}</button></div>`;
}

async function select(rawId) {
  const id = Number(rawId);
  const summary = rooms.find((r) => r.id === id) ?? null;
  if (!summary) return;
  const seq = ++selectSeq;
  cur = summary;
  pop = '';
  if (viewer) stats = viewer.setRoom(cur);
  renderList();
  renderInfo();
  renderHud();
  try {
    const { classroom: full } = await api(`${roomEndpoint()}/${encodeURIComponent(id)}`);
    if (seq !== selectSeq) return;
    cur = full;
    const idx = rooms.findIndex((r) => r.id === id);
    if (idx >= 0) rooms[idx] = full;
    if (viewer) stats = viewer.setRoom(cur);
    renderInfo();
    renderHud();
  } catch (e) {
    if (seq === selectSeq) toast(errText(e), true);
  }
}

function step(d) {
  const o = order();
  if (!o.length) return;
  const i = o.findIndex((r) => r.id === cur?.id);
  select(o[(i + d + o.length) % o.length].id);
}

async function guarded(fn, ok) {
  try {
    await fn();
    toast(ok);
  } catch (e) {
    toast(e.status === 409 ? `Conflict: ${e.message}` : e.status === 403 ? 'You are not permitted to do that.' : errText(e), true);
  }
  const id = cur.id;
  await loadRooms();
  await select(id);
}

$('#list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-id]');
  if (b) select(b.dataset.id);
});

$('#info').addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]')?.dataset.act;
  if (a === 'demo-teacher') {
    startDemoSession('TEACHER').then(() => location.reload()).catch((err) => toast(errText(err), true));
  }
  if (a === 'report') $('#rep').hidden = !$('#rep').hidden;
  if (a === 'reserve') {
    const notes = $('#resNotes')?.value.trim() || null;
    guarded(() => api('/reservations', { method: 'POST', body: { classroomId: cur.id, notes } }), 'Classroom reserved.');
  }
  if (a === 'release' && confirm('Release this reservation?')) {
    guarded(() => api(`/reservations/${encodeURIComponent(cur.activeReservation.id)}/release`, { method: 'POST', body: {} }), 'Reservation released.');
  }
});

$('#info').addEventListener('submit', (e) => {
  if (e.target.id !== 'rep') return;
  e.preventDefault();
  const f = e.target;
  guarded(
    () =>
      api('/equipment-reports', {
        method: 'POST',
        body: {
          classroomId: cur.id,
          equipmentItem: f.equipmentItem.value.trim(),
          issueType: f.issueType.value,
          description: f.description.value.trim()
        }
      }),
    'Equipment report submitted.'
  );
});

$('#hud').addEventListener('click', (e) => {
  const h = e.target.closest('[data-hud]')?.dataset.hud;
  const v = e.target.closest('[data-view]')?.dataset.view;
  const rid = e.target.closest('[data-room]')?.dataset.room;
  if (rid) select(rid);
  if (v) viewer.preset(v);
  if (h === 'prev') step(-1);
  if (h === 'next') step(1);
  if (h === 'cut') { viewer.setCutaway(!viewer.cutaway); renderHud(); }
  if (h === 'rooms' || h === 'info') { pop = pop === h ? '' : h; renderHud(); }
  if (h === 'reserve') {
    const notes = $('#resNotes')?.value.trim() || null;
    guarded(() => api('/reservations', { method: 'POST', body: { classroomId: cur.id, notes } }), 'Classroom reserved.');
  }
});

document.addEventListener('keydown', (e) => {
  if (!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'Escape' && pop) { pop = ''; renderHud(); }
  }
});

$('#bld').addEventListener('change', (e) => {
  bld = e.target.value;
  const o = order();
  if (o.length) select(o[0].id);
});

(async function init() {
  try {
    [user, demoEnabled] = await Promise.all([
      mountShell('classroom-interiors.html', { allowGuest: true }),
      getDemoMode()
    ]);
    await loadRooms();
  } catch (e) {
    $('#info').innerHTML = `<p class="error">${esc(errText(e))}</p>`;
    return;
  }
  try {
    const { InteriorViewer } = await import('./interiorViewer.js');
    viewer = new InteriorViewer($('#c'));
  } catch (e) {
    console.error(e);
    $('#c').hidden = true;
    $('#nogl').hidden = false;
  }
  if (!rooms.length) {
    bld = SAMPLE_PREVIEW_ROOM.building;
    $('#bld').innerHTML = `<option>${esc(bld)}</option>`;
    cur = SAMPLE_PREVIEW_ROOM;
    if (viewer) stats = viewer.setRoom(cur);
    renderInfo();
    renderHud();
    return;
  }
  const names = [...new Set(rooms.map((r) => r.building))].sort();
  const deepId = readPositiveIntParam('classroomId');
  const target = deepId ? rooms.find((r) => r.id === deepId) : null;
  $('#bld').innerHTML = names.map((n) => `<option>${esc(n)}</option>`).join('');
  bld = target ? target.building : names[0];
  $('#bld').value = bld;
  if (deepId && !target) toast('Requested classroom was not found.', true);
  await select(target ? target.id : order()[0].id);
})();
