import { api, errText, ApiError } from './api.js';
import { getDemoMode, startDemoSession } from './layout.js';

const f = document.getElementById('f'), err = document.getElementById('err'), go = document.getElementById('go');
const demoBox = document.getElementById('demoBox');

// Already signed in? Skip straight to the campus.
api('/auth/me').then(() => { location.href = 'dashboard.html'; }).catch(() => {});

getDemoMode().then((enabled) => {
  if (!enabled || !demoBox) return;
  demoBox.hidden = false;
  const runDemo = async (role) => {
    err.hidden = true;
    try {
      await startDemoSession(role);
      location.href = 'dashboard.html';
    } catch (ex) {
      err.textContent = errText(ex);
      err.hidden = false;
    }
  };
  document.getElementById('demoTeacher')?.addEventListener('click', () => runDemo('TEACHER'));
  document.getElementById('demoAdmin')?.addEventListener('click', () => runDemo('ADMIN'));
});

f.addEventListener('submit', async (e) => {
  e.preventDefault(); err.hidden = true; go.disabled = true; go.textContent = 'Signing in…';
  try {
    await api('/auth/login', { method: 'POST', body: { email: f.email.value.trim(), password: f.pw.value } });
    location.href = 'dashboard.html';
  } catch (ex) {
    const m = { 401: 'Invalid email or password.', 403: 'This account is inactive. Contact an administrator.', 429: 'Too many attempts. Please wait before trying again.' };
    err.textContent = (ex instanceof ApiError && m[ex.status]) || errText(ex); err.hidden = false;
  } finally { go.disabled = false; go.textContent = 'Sign in'; }
});
