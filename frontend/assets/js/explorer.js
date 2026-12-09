import { api, ApiError, errText, fetchAllClassrooms } from './api.js';
import { getDemoMode, mountShell, startDemoSession } from './layout.js';
import { esc, toast, LBL, readPositiveIntParam } from './ui.js';
import { LAYOUT, placeRooms, floorLabel, parseFloorNumber } from './campusLayout.js';

const $ = (s) => document.querySelector(s);
let user = null;
let demoEnabled = false;
const roomEndpoint = () => (user ? '/classrooms' : '/public/classrooms');
let rooms = [];
let allRooms = [];
let pagination = { page: 1, limit: 25, total: 0, totalPages: 1 };
let bld = '';
let placed = [];
let nFloors = 1;
let floor = null;
let sel = null;
let cur = null;
let lastStats = null;
let hudOpen = '';
let scene = null;
let mode = 'full';
let page = 1;

function buildQuery() {
  const query = { page, limit: 25 };
  if (bld) query.building = bld;
  const st = $('#st').value;
  const q = $('#q').value.trim();
  const minCap = $('#minCap').value.trim();
  const minChairs = $('#minChairs').value.trim();
  const minComp = $('#minComp').value.trim();
  const cond = $('#cond').value;
  const proj = $('#proj').value;
  const bb = $('#bb').value;
  if (st) query.status = st;
  if (q) query.roomNumber = q;
  if (minCap !== '') query.minCapacity = minCap;
  if (minChairs !== '') query.minChairs = minChairs;
  if (minComp !== '') query.minComputers = minComp;
  if (cond) query.condition = cond;
  if (proj) query.hasProjector = proj;
  if (bb) query.hasBlackboard = bb;
  return query;
}

async function loadBuildings() {
  const all = await fetchAllClassrooms({}, roomEndpoint());
  allRooms = all;
  const names = [...new Set(all.map((r) => r.building))].sort();
  $('#bld').innerHTML = names.length
    ? `<option value="">All buildings</option>${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}`
    : '<option value="">No buildings</option>';
  bld = names.includes(LAYOUT.dbBuilding) ? LAYOUT.dbBuilding : (names[0] ?? '');
  if (bld) $('#bld').value = bld;
  return all;
}

async function loadRooms() {
  const d = await api(roomEndpoint(), { query: buildQuery() });
  rooms = d.items;
  pagination = d.pagination;
}

function rebuild() {
  const activeBuildingRooms = bld ? rooms.filter((r) => r.building === bld) : rooms;
  ({ placed, floors: nFloors } = placeRooms(activeBuildingRooms));
  scene?.setFloors(nFloors);
  scene?.setMarkers(placed);
  $('#floors').innerHTML = Array.from({ length: nFloors }, (_, i) =>
    `<button class="btn ${i === floor ? 'on' : ''}" data-floor="${i}" type="button">${esc(floorLabel(i))}</button>`
  ).join('');
  $('#stats').innerHTML = `<span><b>${pagination.total}</b> matching</span><span><b>${rooms.filter((r) => r.computedStatus === 'AVAILABLE').length}</b> available (page)</span><span><b>${rooms.reduce((a, r) => a + (r.capacity || 0), 0)}</b> cap (page)</span>`;
  renderList();
}

const flabel = (f, empty = 'No floor recorded') => {
  if (f === null || f === undefined || f === '' || f === '—') return empty;
  const n = parseFloorNumber(f);
  return n !== null ? floorLabel(n - LAYOUT.floorBase) : `Floor ${f}`;
};

function renderList() {
  const fOf = new Map(placed.map((p) => [p.room.id, p.floorIdx]));
  const list = floor === null ? rooms : rooms.filter((r) => fOf.get(r.id) === floor);
  $('#state').textContent = !pagination.total
    ? 'No classrooms match these filters.'
    : list.length
      ? ''
      : 'No classrooms on this floor for the active filters.';
  $('#rooms').innerHTML = list.map((r) =>
    `<li><button class="room ${r.id === sel ? 'sel' : ''}" data-id="${esc(r.id)}" type="button"><i class="dot ${r.computedStatus}"></i><b>${esc(r.roomNumber)}</b><span>${esc(flabel(r.floor, 'No floor'))} · cap ${esc(r.capacity)}</span><em>${esc(r.building)} · ${LBL[r.computedStatus] ?? esc(r.computedStatus)}${fOf.has(r.id) ? '' : ' · not on 3D model'}</em></button></li>`
  ).join('');

  const pager = $('#pager');
  if (pagination.totalPages > 1) {
    pager.hidden = false;
    $('#pvPage').disabled = pagination.page <= 1;
    $('#nxPage').disabled = pagination.page >= pagination.totalPages;
    $('#pgInfo').textContent = `Page ${pagination.page} of ${pagination.totalPages}`;
  } else {
    pager.hidden = true;
  }
}

async function openRoom(rawId) {
  const id = Number(rawId);
  sel = id;
  scene?.setSelected(id);
  renderList();
  const d = $('#drawer');
  d.hidden = false;
  d.innerHTML = '<p class="muted">Loading room…</p>';
  const p = placed.find((x) => x.room.id === id);
  if (p && scene && !scene.inside && mode !== 'full') {
    floor = p.floorIdx;
    scene.setView(mode, floor);
  }
  try {
    const { classroom: c } = await api(`${roomEndpoint()}/${encodeURIComponent(id)}`);
    cur = c;
    const ar = c.activeReservation;
    const mine = ar && user && ar.teacherId === user.id;
    const teacher = user?.role === 'TEACHER';
    const act = [];
    if (teacher && c.computedStatus === 'AVAILABLE') {
      act.push('<label class="small">Reservation notes (optional)<input id="resNotes" maxlength="1000" placeholder="Course or purpose (optional)"></label><button class="btn primary" data-act="reserve" type="button">Reserve this classroom</button>');
    }
    if (teacher && mine) {
      act.push('<button class="btn" data-act="release" type="button">Release my reservation</button>');
    }
    if (teacher && !mine && c.computedStatus !== 'AVAILABLE') {
      act.push(`<p class="muted small">Cannot be reserved: ${esc(LBL[c.computedStatus] ?? c.computedStatus)}.</p>`);
    }
    if (user && !teacher) {
      act.push('<p class="muted small">Administrators cannot reserve classrooms. Use <a href="reservations.html">Reservations</a> to intervene or <a href="maintenance.html">Maintenance</a> to log repairs.</p>');
    }
    if (!user) {
      act.push('<p class="muted small">Public read-only view. <a href="login.html">Sign in</a> as a Teacher or Administrator to reserve classrooms or report issues.</p>');
    }
    d.innerHTML = `<button class="btn x" data-act="close" aria-label="Close" type="button">×</button>
      <h2>Room ${esc(c.roomNumber)}</h2><p class="muted small">${esc(c.building)} · ${esc(flabel(c.floor, 'Floor not recorded'))}</p>
      <p><span class="pill ${c.computedStatus}">${LBL[c.computedStatus] ?? esc(c.computedStatus)}</span> <span class="muted small">Operational: ${esc(c.operationalStatus)}</span></p>
      <dl><dt>Capacity</dt><dd>${esc(c.capacity)}</dd><dt>Chairs</dt><dd>${esc(c.chairsCount)}</dd><dt>Computers</dt><dd>${esc(c.computersCount)}</dd><dt>Projector</dt><dd>${c.hasProjector ? 'Yes' : 'No'}</dd><dt>Blackboard</dt><dd>${c.hasBlackboard ? 'Yes' : 'No'}</dd><dt>Condition</dt><dd>${esc(c.condition)}</dd>${c.otherEquipment ? `<dt>Other</dt><dd>${esc(c.otherEquipment)}</dd>` : ''}${Array.isArray(c.openMaintenanceRecords) ? `<dt>Open maintenance</dt><dd>${c.openMaintenanceRecords.length}</dd>` : ''}${Array.isArray(c.openEquipmentReports) ? `<dt>Open equipment reports</dt><dd>${c.openEquipmentReports.length}</dd>` : ''}</dl>
      ${ar ? `<p class="small">Reserved${ar.teacher?.fullName ? ' by ' + esc(ar.teacher.fullName) : mine ? ' by you' : ''} since ${esc(new Date(ar.reservedAt).toLocaleString())}.</p>` : ''}
      ${c.activeReservationAlert ? '<p class="notice">Active reservation flagged by backend (see Maintenance / Reservations).</p>' : ''}
      <div class="actions">${act.join('')}${scene ? '<button class="btn" data-act="enter" type="button">Enter classroom (3D interior)</button>' : ''}${user ? '<button class="btn" data-act="report" type="button">Report equipment problem</button>' : `${demoEnabled ? '<button class="btn" data-act="demo-teacher" type="button">Try as Teacher (Demo)</button>' : ''}<a class="btn primary" href="login.html">Sign in</a>`}</div>
      ${user ? `<form id="rep" hidden><label>Equipment item<input name="equipmentItem" required minlength="2" maxlength="100"></label>
      <label>Issue<select name="issueType"><option>DAMAGED</option><option>MISSING</option><option>MALFUNCTIONING</option><option>OTHER</option></select></label>
      <label>Description<textarea name="description" required minlength="5" maxlength="2000" rows="3"></textarea></label><button class="btn primary" type="submit">Submit report</button></form>` : ''}`;
    d.dataset.res = ar?.id ?? '';
  } catch (e) {
    d.innerHTML = `<p class="error">${esc(errText(e))}</p><button class="btn" data-act="close" type="button">Close</button>`;
  }
}

async function refresh() {
  await Promise.all([
    loadRooms(),
    fetchAllClassrooms({}, roomEndpoint()).then((r) => { allRooms = r; })
  ]);
  rebuild();
  if (sel) await openRoom(sel);
  if (scene?.inside && cur) renderHud(scene.swapRoom(cur));
}

async function guarded(fn, ok) {
  try {
    await fn();
    toast(ok);
    await refresh();
  } catch (e) {
    toast(
      e instanceof ApiError && e.status === 409
        ? `Conflict: ${e.message} The room list was refreshed.`
        : e.status === 403
          ? 'You are not permitted to do that.'
          : errText(e),
      true
    );
    if (e.status === 409) await refresh();
  }
}

$('#drawer').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  const d = $('#drawer');
  if (!btn) return;
  const a = btn.dataset.act;
  if (a === 'close') {
    d.hidden = true;
    sel = null;
    cur = null;
    scene?.setSelected(null);
    renderList();
  }
  if (a === 'enter') enter();
  if (a === 'demo-teacher') {
    startDemoSession('TEACHER').then(() => location.reload()).catch((err) => toast(errText(err), true));
  }
  if (a === 'report') $('#rep').hidden = !$('#rep').hidden;
  if (a === 'reserve') {
    const notes = $('#resNotes')?.value.trim() || null;
    guarded(() => api('/reservations', { method: 'POST', body: { classroomId: sel, notes } }), 'Classroom reserved.');
  }
  if (a === 'release' && confirm('Release this reservation?')) {
    guarded(() => api(`/reservations/${encodeURIComponent(d.dataset.res)}/release`, { method: 'POST', body: {} }), 'Reservation released.');
  }
});

$('#drawer').addEventListener('submit', (e) => {
  if (e.target.id !== 'rep') return;
  e.preventDefault();
  const f = e.target;
  guarded(
    () =>
      api('/equipment-reports', {
        method: 'POST',
        body: {
          classroomId: sel,
          equipmentItem: f.equipmentItem.value.trim(),
          issueType: f.issueType.value,
          description: f.description.value.trim()
        }
      }),
    'Equipment report submitted.'
  );
});

const floorRank = (f) => parseFloorNumber(f) ?? 999;
const order = () => (allRooms.length ? allRooms : rooms)
  .filter((r) => !bld || r.building === bld)
  .sort((a, b) => (floorRank(a.floor) - floorRank(b.floor)) || String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true }));

function roomChips() {
  const by = new Map();
  order().forEach((r) => {
    const k = r.floor ?? '—';
    (by.get(k) ?? by.set(k, []).get(k)).push(r);
  });
  return `<div class="hud-rooms">${[...by].map(([f, rs]) => {
    const lbl = esc(flabel(f, 'No floor'));
    return `<div class="hud-floor"><span>${lbl}</span>${rs.map((r) =>
      `<button class="chip ${r.id === cur?.id ? 'on' : ''}" data-room="${esc(r.id)}" title="${esc(LBL[r.computedStatus] ?? r.computedStatus)}" type="button"><i class="dot ${r.computedStatus}"></i>${esc(r.roomNumber)}</button>`
    ).join('')}</div>`;
  }).join('')}</div>`;
}

async function goRoom(rawId) {
  const id = Number(rawId);
  hudOpen = '';
  await openRoom(id);
  if (scene?.inside && cur?.id === id) renderHud(scene.swapRoom(cur));
}

function step(d) {
  const o = order();
  if (!o.length) return;
  const i = o.findIndex((r) => r.id === cur?.id);
  goRoom(o[(i + d + o.length) % o.length].id);
}

const VIEWS = [
  ['default', 'Overview'],
  ['front', 'Front wall'],
  ['back', 'Back wall'],
  ['windows', 'Window wall'],
  ['computers', 'Computer desks'],
  ['projector', 'Projector']
];

function renderHud(s) {
  lastStats = s;
  const c = cur;
  if (!c || !scene) return;
  const can = user?.role === 'TEACHER' && c.computedStatus === 'AVAILABLE';
  const note = `<div class="hud-pop hud-note small">Provisional interior modelled on your two photos (same template for all rooms). From this room's record: ${s.chairsShown}/${esc(c.chairsCount)} chairs, ${s.pcShown}/${esc(c.computersCount)} computers, projector ${c.hasProjector ? 'yes, RGB cable to the teacher PC' : 'no'}, board ${c.hasBlackboard ? 'yes' : 'no'}. Model limit: ${s.chairsMax} chairs, ${s.pcMax} computers.</div>`;
  $('#hud').innerHTML = `<div class="hud-top"><b>Room ${esc(c.roomNumber)}</b><span class="small">${esc(flabel(c.floor, '—'))}</span><span class="pill ${c.computedStatus}">${LBL[c.computedStatus] ?? esc(c.computedStatus)}</span>
    <button class="btn" data-hud="prev" aria-label="Previous room" type="button">‹</button><button class="btn" data-hud="next" aria-label="Next room" type="button">›</button><button class="btn" data-hud="rooms" type="button">Rooms ▾</button><button class="btn" data-hud="info" aria-label="About this model" type="button">ⓘ</button>${can ? '<button class="btn primary" data-hud="reserve" type="button">Reserve</button>' : ''}<button class="btn" data-hud="exit" type="button">↩ Exit</button></div>
    ${hudOpen === 'info' ? note : hudOpen === 'rooms' ? `<div class="hud-pop">${roomChips()}</div>` : ''}
    <div class="hud-views">${VIEWS.map(([k, l]) => `<button class="btn" data-view="${k}" type="button">${l}</button>`).join('')}<button class="btn" data-hud="cut" type="button">${scene.cutaway ? 'Show ceiling' : 'Hide ceiling'}</button></div>`;
}

async function enter() {
  if (!scene || !cur) return;
  hudOpen = '';
  const st = $('#stage');
  st.classList.add('fading');
  await new Promise((r) => setTimeout(r, 250));
  try {
    renderHud(await scene.enterRoom(cur));
    st.classList.add('inside');
  } catch (e) {
    toast('Could not open the interior: ' + errText(e), true);
  }
  st.classList.remove('fading');
}

$('#hud').addEventListener('click', async (e) => {
  const h = e.target.closest('[data-hud]')?.dataset.hud;
  const v = e.target.closest('[data-view]')?.dataset.view;
  const rid = e.target.closest('[data-room]')?.dataset.room;
  if (rid) await goRoom(rid);
  if (h === 'prev') step(-1);
  if (h === 'next') step(1);
  if (v) scene.preset(v);
  if (h === 'cut') {
    scene.setCutaway(!scene.cutaway);
    renderHud(lastStats);
  }
  if (h === 'rooms' || h === 'info') {
    hudOpen = hudOpen === h ? '' : h;
    renderHud(lastStats);
  }
  if (h === 'exit') {
    hudOpen = '';
    scene.exitRoom();
    $('#stage').classList.remove('inside');
    $('#hud').innerHTML = '';
  }
  if (h === 'reserve') {
    const notes = $('#resNotes')?.value.trim() || null;
    await guarded(() => api('/reservations', { method: 'POST', body: { classroomId: sel, notes } }), 'Classroom reserved.');
    if (scene.inside && cur) renderHud(scene.swapRoom(cur));
  }
});

document.addEventListener('keydown', (e) => {
  if (scene?.inside && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'Escape') $('#hud').querySelector('[data-hud="exit"]')?.click();
  }
});

$('#browse').addEventListener('click', async () => {
  const o = order();
  if (!scene) return toast('3D is not available on this device.', true);
  if (!o.length) return toast('No classrooms loaded for this building.', true);
  $('#intro')?.remove();
  await openRoom(o[0].id);
  enter();
});

$('#rooms').addEventListener('click', (e) => {
  const b = e.target.closest('[data-id]');
  if (b) openRoom(b.dataset.id);
});

$('#floors').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-floor]');
  if (!btn) return;
  const i = Number(btn.dataset.floor);
  floor = floor === i ? null : i;
  if (floor !== null && mode === 'full') setMode('floor');
  else scene?.setView(mode, floor);
  rebuild();
});

function setMode(m) {
  mode = m;
  if (m === 'floor' && floor === null) floor = 0;
  if (m !== 'floor') scene?.setView(m, m === 'exploded' ? floor : null);
  else scene?.setView('floor', floor);
  if (m === 'full') floor = null;
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  rebuild();
}

$('#modes').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-mode]');
  if (btn) setMode(btn.dataset.mode);
});

document.querySelector('.cam').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-cam]');
  if (!scene || !btn) return;
  const c = btn.dataset.cam;
  ({
    in: () => scene.zoom(0.7),
    out: () => scene.zoom(1.4),
    top: () => scene.topView(),
    ground: () => scene.groundView(),
    reset: () => scene.home()
  })[c]();
});

$('#fs').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : $('#stage').requestFullscreen?.()));

$('#filterForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  page = 1;
  sel = null;
  cur = null;
  $('#drawer').hidden = true;
  await loadRooms();
  rebuild();
});

$('#resetFilters').addEventListener('click', async () => {
  $('#filterForm').reset();
  if (bld) $('#bld').value = bld;
  floor = null;
  page = 1;
  sel = null;
  cur = null;
  $('#drawer').hidden = true;
  await loadRooms();
  rebuild();
});

$('#bld').addEventListener('change', async (e) => {
  if (scene?.inside) { hudOpen = ''; scene.exitRoom(); $('#stage').classList.remove('inside'); $('#hud').innerHTML = ''; }
  bld = e.target.value;
  floor = null;
  page = 1;
  sel = null;
  cur = null;
  $('#drawer').hidden = true;
  await loadRooms();
  rebuild();
});

$('#pvPage').addEventListener('click', async () => {
  if (page > 1) {
    page--;
    await loadRooms();
    rebuild();
  }
});

$('#nxPage').addEventListener('click', async () => {
  if (page < pagination.totalPages) {
    page++;
    await loadRooms();
    rebuild();
  }
});

$('#openRefs').addEventListener('click', () => $('#refDlg').showModal());
$('#closeRefs').addEventListener('click', () => $('#refDlg').close());

$('#skip').addEventListener('click', () => scene?.skipJourney());
$('#replay').addEventListener('click', () => {
  $('#journey').classList.add('on');
  scene?.playJourney(() => $('#journey').classList.remove('on'));
});

(async function init() {
  const deepId = readPositiveIntParam('classroomId');
  let deepTarget = null;
  try {
    [user, demoEnabled] = await Promise.all([
      mountShell('campus-explorer.html', { allowGuest: true }),
      getDemoMode()
    ]);
    const allRooms = await loadBuildings();
    if (deepId) {
      deepTarget = allRooms.find((r) => r.id === deepId) ?? null;
      if (deepTarget) {
        bld = deepTarget.building;
        $('#bld').value = bld;
        const inBuilding = allRooms.filter((r) => r.building === bld);
        const idx = inBuilding.findIndex((r) => r.id === deepTarget.id);
        if (idx >= 0) page = Math.floor(idx / 25) + 1;
      }
    }
    await loadRooms();
  } catch (e) {
    $('#state').textContent = errText(e);
    $('#state').className = 'error';
    return;
  }
  try {
    const { CampusScene } = await import('./campus3d.js');
    scene = new CampusScene($('#c'), {
      onPickRoom: openRoom,
      onPickFloor: (i) => {
        floor = i;
        setMode('floor');
      }
    });
  } catch (e) {
    console.error(e);
    $('#c').hidden = true;
    $('#nogl').hidden = false;
    document.querySelector('.bar.cam').hidden = true;
  }
  rebuild();
  const intro = $('#intro');
  if (!scene || deepTarget) intro?.remove();
  else {
    const start = (play) => {
      intro.classList.add('hide');
      setTimeout(() => intro.remove(), 400);
      if (play) {
        $('#journey').classList.add('on');
        scene.playJourney(() => $('#journey').classList.remove('on'));
      }
    };
    $('#enter').addEventListener('click', () => start(true));
    $('#skipintro').addEventListener('click', () => start(false));
  }
  if (deepTarget) await openRoom(deepTarget.id);
  else if (deepId) toast('Requested classroom was not found.', true);
})();
