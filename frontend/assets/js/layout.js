// Shared shell: Ambo University · Woliso Campus identity + role-aware navigation.
import { api } from './api.js';
import { esc } from './ui.js';

const BASE_NAV = [
  ['dashboard.html', 'Dashboard'],
  ['campus-explorer.html', 'Campus Explorer'],
  ['classroom-interiors.html', 'Classroom Interiors'],
  ['classrooms.html', 'Classrooms'],
  ['reservations.html', 'Reservations'],
  ['maintenance.html', 'Maintenance'],
  ['history.html', 'History'],
  ['settings.html', 'Settings']
];

const PUBLIC_NAV = [
  ['campus-explorer.html', 'Campus Explorer'],
  ['classroom-interiors.html', 'Classroom Interiors'],
  ['classrooms.html', 'Classrooms']
];

export function getNavForRole(role) {
  const items = [...BASE_NAV];
  if (role === 'ADMIN') {
    items.splice(6, 0, ['users.html', 'Users']);
  }
  return items;
}

function wireBurger() {
  const nav = document.getElementById('nav');
  const b = document.getElementById('burger');
  b?.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    b.setAttribute('aria-expanded', String(isOpen));
  });
}

export async function mountShell(active, { allowGuest = false } = {}) {
  let user = null;
  try {
    const data = await api('/auth/me', { redirectOn401: !allowGuest }); // 401 -> api.js redirects when protected
    user = data.user;
  } catch (err) {
    if (!allowGuest || err?.status !== 401) {
      throw err;
    }
  }

  if (!user) {
    document.getElementById('top').innerHTML = `<button class="btn burger" id="burger" aria-label="Menu" aria-expanded="false">☰</button>
      <span class="brand">CATS</span><span class="uni"><b>AMBO UNIVERSITY</b> · WOLISO CAMPUS</span>
      <nav id="nav" aria-label="Primary">${PUBLIC_NAV.map(([h, l]) => `<a href="${h}"${h === active ? ' class="active" aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <span class="grow"></span><span class="small who">Public View</span><a class="btn primary" href="login.html">Sign in</a>`;
    wireBurger();
    return null;
  }

  const navItems = getNavForRole(user.role);
  document.getElementById('top').innerHTML = `<button class="btn burger" id="burger" aria-label="Menu" aria-expanded="false">☰</button>
    <span class="brand">CATS</span><span class="uni"><b>AMBO UNIVERSITY</b> · WOLISO CAMPUS</span>
    <nav id="nav" aria-label="Primary">${navItems.map(([h, l]) => `<a href="${h}"${h === active ? ' class="active" aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
    <span class="grow"></span><span class="small who">${esc(user.fullName)} · ${esc(user.role)}</span><button class="btn" id="logout">Sign out</button>`;
  wireBurger();
  document.getElementById('logout').addEventListener('click', async () => {
    try {
      await api('/auth/logout', { method: 'POST', body: {} });
    } finally {
      location.href = 'login.html';
    }
  });
  return user;
}
