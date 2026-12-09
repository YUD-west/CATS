import { api } from './api.js';
api('/auth/me', { redirectOn401: false })
  .then(() => { location.href = 'dashboard.html'; })
  .catch(() => { location.href = 'campus-explorer.html'; });
