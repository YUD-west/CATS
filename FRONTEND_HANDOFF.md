# CATS frontend — Ambo University Woliso Campus (PARTIAL; NOT yet run against the real backend)

Written from the supplied backend contract only. Nothing here has been executed against the CATS backend. Do not call it integrated or production-ready until the checklist passes.

## Built
| Page | Files | Endpoints used |
|---|---|---|
| `index.html` | `index.js` | `GET /auth/me` -> dashboard or login |
| `login.html` | `login.js` | `POST /auth/login` (401/403/429 messages) |
| `dashboard.html` | `dashboard.js` | `GET /dashboard/summary` (admin and teacher variants) |
| `campus-explorer.html` | `explorer.js`, `campus3d.js`, `campusLayout.js` | `GET /classrooms`, `GET /classrooms/:id`, `POST /reservations`, `POST /reservations/:id/release`, `POST /equipment-reports` |
| `reservations.html` | `reservations.js` | `GET /reservations`, `POST /reservations/:id/release` (teacher), `POST /reservations/:id/intervene` (admin, reason >= 5) |
| `settings.html` | `settings.js` | `PATCH /auth/password`, `POST /auth/logout`, `POST /auth/logout-all` |
Shared: `api.js` (cookie + CSRF headers + error envelope), `layout.js` (identity header, role-aware nav, mobile menu), `ui.js`, `assets/css/styles.css`.

## NOT built yet
`classrooms.html` (inventory + admin CRUD), `maintenance.html`, `history.html` (reservation history + audit), `users.html`. Contracts are known; UI is not written. Also not built: Motion library (CSS transitions and Three.js tweening are used), 360 panorama, a tablet-specific layout (the layout is a single breakpoint at 860px), and a left sidebar (navigation is a header bar that collapses to a menu on mobile). The nav only links to pages that exist.

## Identity
Gate intro (Enter campus / Skip intro) shows AMBO UNIVERSITY / WOLISO CAMPUS over the gate photo. The 3D gate arch carries the same text; the building carries WOLISO CAMPUS / NEW CLASSROOMS as a roofline sign on both faces. The gate and building shapes are provisional boxes, not reconstructions of the photos.

## Images (place real files if you prefer originals)
`assets/images/woliso-main-gate.jpg`, `woliso-academic-building.jpg`, `woliso-campus-aerial-1.jpg` (converted from your uploads), plus `woliso-gate-render.jpg` (the 3D gate render). `woliso-campus-aerial-2.jpg` is MISSING: only one aerial photo was supplied. Only the gate photo is used (login + intro background); a missing file just drops that background.

## Setup
1. Copy `frontend/` to `CATS/frontend/`.
2. Approve and add one line to `backend/src/app.js` (before the 404 handler): `app.use(express.static(path.join(__dirname,'../../frontend')))`.
3. Local Three.js 0.160.0 (CSP allows only `'self'` scripts; import maps need inline script, hence the sed):
```
npm pack three@0.160.0 && tar xf three-0.160.0.tgz
cp package/build/three.module.js frontend/assets/vendor/three/
cp package/examples/jsm/controls/OrbitControls.js frontend/assets/vendor/three/
sed -i "s#from 'three'#from './three.module.js'#" frontend/assets/vendor/three/OrbitControls.js
```
4. Browse `http://localhost:4000/` (not file://, not another port: the CSRF guard checks Origin/Referer).

## Uncertainties (verify against source)
1. `classroom.floor` type/base (default `floorBase: 0` in `campusLayout.js`); real `building` names (`LAYOUT.dbBuilding` is null, chosen in the UI).
2. Shapes of items inside dashboard lists and `/reservations` rows are undocumented. The dashboard prints only whitelisted fields that exist; the reservations table falls back to raw `classroomId` / `teacherId` when `classroom` / `teacher` objects are absent.
3. `activeReservation.teacher` optional; Release owner check assumes `teacherId === user.id` with equal types.
4. Pagination: client loops `limit=100` for classrooms and uses `limit=20` for reservations; max limits unconfirmed.
5. Helmet directives other than `scriptSrc`/`imgSrc` unknown. No inline scripts, no inline style attributes, same-origin fetch, canvas textures only.
6. Canvas-generated signs use the Inter font only if installed (system sans fallback).

## Honest geometry
Building/gate shape, floor-count default (4) and in-floor marker positions are illustrative (`campusLayout.js`). A marker's floor comes from the DB; its x/z slot does not. Unplaced rooms stay in the list ("not on 3D model"). No backend, schema or migration change is made or assumed.

## Verification checklist
- [ ] Static mount serves `/`; `/` routes to login when signed out and to dashboard when signed in.
- [ ] Login 200 / 401 / 403 / 429; logout; logout-all; password change (current session kept).
- [ ] DevTools: `credentials`, `X-Requested-With: fetch`, JSON Content-Type on every POST/PATCH (incl. bodyless); no CSP violations; nothing in storage.
- [ ] Dashboard numbers match the DB for both roles; no teacher access to admin data (403 handled).
- [ ] Teacher: reserve only AVAILABLE; second teacher gets 409 message; release own only. Admin: no Reserve button; intervene needs reason >= 5.
- [ ] Explorer: intro Enter/Skip, replay, skip journey, reduced-motion; orbit/pan/zoom/top/ground/reset/fullscreen; floor isolate and exploded; markers match `computedStatus`; unmapped rooms listed.
- [ ] Signs read AMBO UNIVERSITY / WOLISO CAMPUS and WOLISO CAMPUS / NEW CLASSROOMS.
- [ ] Mobile 360-390px: no horizontal overflow, nav menu works, markers tappable (list as alternative), WebGL-off fallback.
- [ ] Console clean on every built page.
