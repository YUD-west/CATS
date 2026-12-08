import { api, errText } from './api.js';
import { mountShell } from './layout.js';
import { esc } from './ui.js';
const root = document.getElementById('root');
const ADMIN = [['totalClassrooms', 'Total classrooms'], ['availableClassrooms', 'Available'], ['reservedClassrooms', 'Reserved'], ['underMaintenanceClassrooms', 'Under maintenance'], ['outOfServiceClassrooms', 'Out of service'], ['activeReservations', 'Active reservations']];
const TEACH = [['availableClassrooms', 'Available classrooms'], ['myActiveReservations', 'My active reservations'], ['myReservationHistory', 'My reservation history']];
// Verified against dashboardService.js DTO shapes (avoiding duplicate timestamps on reservations).
const pick = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const FIELDS = ['classroom.building', 'classroom.roomNumber', 'roomNumber', 'teacher.fullName', 'reportedBy.fullName', 'title', 'equipmentItem', 'issueType', 'status', 'action'];
const describe = (i) => {
  const parts = FIELDS.map((f) => pick(i, f)).filter((v) => v != null && typeof v !== 'object');
  const ts = i?.reservedAt ?? i?.reportedAt ?? i?.createdAt;
  if (ts) parts.push(new Date(ts).toLocaleString());
  return parts.join(' · ') || '(no displayable fields)';
};
const link = (i) => (i?.classroom?.id
  ? ` <a class="small" href="campus-explorer.html?classroomId=${encodeURIComponent(i.classroom.id)}">Explorer</a> · <a class="small" href="classroom-interiors.html?classroomId=${encodeURIComponent(i.classroom.id)}">3D Interior</a>`
  : '');
const list = (t, a) => `<section class="panel"><h2>${t}</h2>${a?.length ? `<ul class="list">${a.map((i) => `<li>${esc(describe(i))}${link(i)}</li>`).join('')}</ul>` : '<div class="state">Nothing to show.</div>'}</section>`;
async function load() {
  root.innerHTML = '<div class="state">Loading…</div>';
  try {
    const d = await api('/dashboard/summary'), S = d.role === 'ADMIN' ? ADMIN : TEACH;
    root.innerHTML = `<div class="cards">${S.map(([k, l]) => `<div class="card"><b>${esc(d.stats?.[k] ?? '—')}</b>${l}</div>`).join('')}</div>
      <p><a class="btn primary" href="campus-explorer.html">Enter the campus explorer</a></p>` +
      (d.role === 'ADMIN' ? list('Recent reservations', d.recentReservations) + list('Recent maintenance reports', d.recentMaintenanceReports) + list('Recent equipment reports', d.recentEquipmentReports)
        : list('My active reservations', d.myActiveReservations) + list('Recent activity', d.recentActivity));
  } catch (e) { root.innerHTML = `<div class="state error">${esc(errText(e))}<br><button class="btn" id="retry">Retry</button></div>`; document.getElementById('retry').onclick = load; }
}
mountShell('dashboard.html').then(load).catch((e) => { root.innerHTML = `<div class="state error">${esc(errText(e))}</div>`; });
