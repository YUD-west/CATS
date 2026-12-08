# TASK FOR ANTIGRAVITY — add the CATS frontend to the existing project

Paste this whole file into Antigravity. Project root: `C:\Users\Administrator\Documents\antigravity\proud-pasteur\CATS`.

## Hard rules
- Do NOT modify: `backend/prisma/*` (schema, migrations), any controller, service, route, validator, database record, or `.env`.
- The ONLY backend edit allowed (already approved): mount static files in `backend/src/app.js` (step 3). If the CSP in `security.js` blocks something, report the exact violation first; do not loosen it silently.
- No React/Vue/Angular, no build step, no CDN scripts, no tokens in web storage.
- Do not claim "integrated" or "production-ready" until step 6 passes. Report failures honestly.

## Steps
1. **Copy** the delivered folder `frontend/` over `CATS\frontend\` (keep `.gitkeep` if you like). Copy `frontend-setup/` next to it as `CATS\frontend-setup\` (it is tooling and must NOT be inside `frontend/`, which is served publicly).
2. **Vendor Three.js locally** (PowerShell):
   ```
   cd CATS\frontend-setup
   npm install
   npm run setup -- ..\frontend
   npm run verify -- ..\frontend
   ```
   `verify` must end with "All static checks passed" (the optional missing `woliso-campus-aerial-2.jpg` warning is expected).
3. **Mount the frontend** in `backend/src/app.js`. Inspect the file first. Add after the helmet/security/cookie middleware and `/api` routes, and BEFORE any 404/error handler:
   ```js
   import path from 'node:path';
   import { fileURLToPath } from 'node:url';
   const __dirname = path.dirname(fileURLToPath(import.meta.url));   // skip if already defined
   app.use(express.static(path.join(__dirname, '../../frontend')));
   ```
   Do not use `app.get('*')` fallbacks. Keep the app ESM style the file already uses.
4. **Resolve the unverified assumptions from the real source** (read-only inspection), then update the frontend config accordingly and list what you changed:
   | Question | Where to look | Frontend place |
   |---|---|---|
   | Is `classroom.floor` an integer? Is ground floor 0 or 1? | `schema.prisma`, `validators/schemas.js`, classroom controller | `assets/js/campusLayout.js` → `floorBase`, `floorLabels` |
   | Exact `building` string of the academic block | classroom data via `GET /api/classrooms` | `campusLayout.js` → `dbBuilding` |
   | Fields of items in `recentReservations`, `recentMaintenanceReports`, `recentEquipmentReports`, `myActiveReservations`, `recentActivity` | dashboard controller | `assets/js/dashboard.js` → `FIELDS` |
   | Does a reservation row include `classroom` and `teacher` objects? | reservation controller/service | `assets/js/reservations.js` (row rendering) |
   | Is `activeReservation.teacher` visible to teachers? Is `teacherId` the same type as `user.id`? | classroom DTO | `assets/js/explorer.js` (Release owner check) |
   | Max `limit` accepted | `validators/schemas.js` | `explorer.js` (`limit: 100`), `reservations.js` (`limit: 20`) |
   | Other Helmet CSP directives | `middleware/security.js` | none expected; report any browser CSP violation |
5. **Run** the backend (port 4000) and open `http://localhost:4000/` (never `file://`).
6. **Verification (report each as PASS/FAIL with evidence)**
   - `/` → login when signed out; dashboard after login. Login 200/401/403/429 messages.
   - DevTools Network: every request has the `cats_session` cookie, `X-Requested-With: fetch`, and `Content-Type: application/json` on all POST/PATCH (including bodyless logout/release). No CSP errors in Console. Application tab shows no JWT/password in storage.
   - Teacher: reserve an AVAILABLE room; second reserve → 409 message; release own reservation; cannot release others'; equipment report works.
   - Admin: no Reserve button; reservation Intervene requires a reason ≥ 5 chars; `GET /api/reservations` shows all.
   - Dashboard numbers equal the database for both roles.
   - Explorer: Enter campus/Skip intro, journey skip/replay, orbit/pan/zoom/top/ground/reset/fullscreen, floor isolate + exploded, markers match `computedStatus`, rooms without a floor appear in the list as "not on 3D model", signs read AMBO UNIVERSITY / WOLISO CAMPUS and WOLISO CAMPUS / NEW CLASSROOMS.
   - Responsive at 1280, 768 and 375 px: no horizontal overflow, menu works.
   - Settings: password change keeps current session; logout; logout-all.
7. **Report back**: files changed (should be only `frontend/`, `frontend-setup/`, and `backend/src/app.js`), the answers to the step-4 table, the step-6 results, and any deviations.

## Not yet built (do not invent these; they need a follow-up)
`classrooms.html`, `maintenance.html`, `history.html`, `users.html`, 360° panorama. `woliso-campus-aerial-2.jpg` was never supplied. The 3D building/gate are provisional box models; marker x/z slots are illustrative.
