import { api, errText, ApiError } from './api.js';

const f = document.getElementById('f'), err = document.getElementById('err'), go = document.getElementById('go');

// Already signed in? Skip straight to the campus.
api('/auth/me').then(() => { location.href = 'dashboard.html'; }).catch(() => {});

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
