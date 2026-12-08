import { api, errText } from './api.js';
import { mountShell } from './layout.js';
import { esc, toast } from './ui.js';
const root = document.getElementById('root');
mountShell('settings.html').then((u) => {
  root.innerHTML = `<section class="panel"><h2>Profile</h2><p><b>Name</b> ${esc(u.fullName)}</p><p><b>Email</b> ${esc(u.email)}</p><p><b>Role</b> ${esc(u.role)}</p><p><b>Department</b> ${esc(u.department ?? '—')}</p></section>
  <section class="panel"><h2>Change password</h2><form id="pw"><label>Current password<input name="c" type="password" autocomplete="current-password" required></label>
  <label>New password (12+ characters, upper, lower, digit; different from current)<input name="n" type="password" autocomplete="new-password" required minlength="12"></label>
  <p id="pe" class="error" role="alert" hidden></p><button class="btn primary" type="submit">Change password</button></form></section>
  <section class="panel"><h2>Sessions</h2><button class="btn" id="la">Sign out of all devices</button></section>`;
  document.getElementById('pw').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, pe = document.getElementById('pe'); pe.hidden = true;
    try { const r = await api('/auth/password', { method: 'PATCH', body: { currentPassword: f.c.value, newPassword: f.n.value } }); f.reset(); toast(`Password changed. Other sessions signed out: ${r.revokedOtherSessions ?? 0}.`); }
    catch (x) { pe.textContent = errText(x); pe.hidden = false; }
  });
  document.getElementById('la').addEventListener('click', async () => {
    if (!confirm('Sign out of every device, including this one?')) return;
    try { await api('/auth/logout-all', { method: 'POST', body: {} }); } catch (x) { toast(errText(x), true); return; }
    location.href = 'login.html';
  });
}).catch((e) => { root.innerHTML = `<div class="state error">${esc(errText(e))}</div>`; });
