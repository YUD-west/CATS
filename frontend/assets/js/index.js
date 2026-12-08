import { api } from './api.js';
api('/auth/me').then(() => { location.href = 'dashboard.html'; }).catch(() => { location.href = 'login.html'; });
