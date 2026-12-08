<div align="center">
  <img src="docs/assets/cats-banner.svg" alt="CATS — Classroom Availability Tracking System" width="100%">

  <br><br>

  <p>
    <a href="https://github.com/YUD-west/CATS/actions/workflows/ci.yml"><img src="https://img.shields.io/badge/CI-GitHub_Actions-1B6B4A?style=flat-square&logo=githubactions&logoColor=white" alt="CI Status"></a>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D20.0.0-0F2742?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 20+">
    <img src="https://img.shields.io/badge/MySQL-8.x_InnoDB-144439?style=flat-square&logo=mysql&logoColor=white" alt="MySQL 8 InnoDB">
    <img src="https://img.shields.io/badge/Prisma-6.6-0F2742?style=flat-square&logo=prisma&logoColor=white" alt="Prisma ORM">
    <img src="https://img.shields.io/badge/Three.js-0.160.0-1B6B4A?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js 0.160.0">
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0F2742?style=flat-square" alt="MIT License"></a>
  </p>

  <p>
    <strong>Built for Ambo University · Woliso Campus</strong><br>
    Live classroom availability, single-active-room reservations, equipment &amp; maintenance governance, and 3D campus navigation.
  </p>

  <p>
    <a href="#product-showcase">Showcase</a> ·
    <a href="#system-architecture">Architecture</a> ·
    <a href="#database-design">Database ER</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="docs/api-reference.md">API Reference</a> ·
    <a href="docs/roadmap.md">Roadmap</a>
  </p>
</div>

---

## Why CATS Exists

On a busy multi-floor campus, instructors and academic coordinators often lose lecture minutes walking between rooms or relying on static timetables when a room is already occupied, missing a working projector, or temporarily closed for electrical maintenance. Conversely, campus administrators need reliable records explaining why rooms went offline or who intervened on a lingering booking.

**CATS (Classroom Availability Tracking System)** replaces informal status checks with one concurrency-safe MySQL source of truth exposed across clean operational tables and interactive 3D campus views.

---

## Product Showcase

### End-to-End Walkthrough

<div align="center">
  <img src="docs/screenshots/cats-demo.gif" alt="CATS live application walkthrough across login, dashboard, 3D explorer, 3D interior, classrooms, and maintenance triage" width="92%">
</div>

### 1. Campus Authentication & Role-Scoped Dashboard

Public self-registration is disabled by design. Initial administrators are provisioned through a MySQL advisory-locked CLI (`npm run bootstrap:admin`), and user accounts are managed solely by authenticated administrators. After sign-in, teachers and administrators land on a live summary showing campus-wide room counts, active reservations, maintenance holds, and recent equipment reports.

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/01-login.png" alt="CATS Sign-In Screen over Woliso Campus Gate" width="100%">
      <p align="center"><sub><strong>Campus Sign-In:</strong> HttpOnly cookie sessions + login rate limiting over Woliso Campus gate photography.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/02-dashboard.png" alt="CATS Admin Dashboard Summary" width="100%">
      <p align="center"><sub><strong>Live Dashboard:</strong> Real-time classroom totals, reservation activity, maintenance locks, and deep links.</sub></p>
    </td>
  </tr>
</table>

### 2. Interactive 3D Campus Explorer & Classroom Interiors

Using locally vendored Three.js (`0.160.0`) under strict Content Security Policy (`script-src 'self'`), users can explore campus buildings floor-by-floor, switch into exploded views, inspect status-colored markers (`AVAILABLE`, `RESERVED`, `UNDER_MAINTENANCE`, `OUT_OF_SERVICE`), and step inside individual classrooms where projector, blackboard, chair, and computer counts reflect live database fields.

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/03-campus-explorer.png" alt="CATS 3D Campus Explorer Exploded Floor View" width="100%">
      <p align="center"><sub><strong>3D Campus Explorer:</strong> Multi-floor building inspection, live status pins, filters, and fallback room directory.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/04-classroom-interiors.png" alt="CATS 3D Classroom Interior Viewer" width="100%">
      <p align="center"><sub><strong>3D Classroom Interior:</strong> Room NC-102 rendered with live workstation, projector, blackboard, and Teacher Reserve HUD.</sub></p>
    </td>
  </tr>
</table>

> **3D Scope Transparency:** Building geometry, floor slot coordinates (`frontend/assets/js/campusLayout.js`), and room layouts (`frontend/assets/js/classroomInterior.js`, capped visually at 54 chairs and 12 workstations) are illustrative 3D visualization templates synchronized to live database status and counts rather than exact CAD floor plans.

### 3. Classroom Search, Reservations & Maintenance Governance

Every workflow respects strict server-side role boundaries (`TEACHER` vs. `ADMIN`), shared pagination lookups, cross-page deep links (`?room=`, `?classroomId=`, `?reservationId=`), and atomic database locking:

- **Teachers** reserve `AVAILABLE` rooms with optional notes, release only their own active bookings, view reservation history, and submit equipment defect reports.
- **Administrators** create, edit, and safely delete classrooms (deletion blocked when history exists), place blocking maintenance holds (`UNDER_MAINTENANCE` / `OUT_OF_SERVICE`), triage equipment reports, intervene on reservations with mandatory audit reasons, search/deactivate users with instant session revocation, and filter append-only audit logs.

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/05-classrooms.png" alt="CATS Classrooms Inventory and Filters" width="100%">
      <p align="center"><sub><strong>Classrooms Directory:</strong> Combined capability/status filters and role-enforced Reserve, Release, Details, and Report actions.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/06-maintenance-reports.png" alt="CATS Maintenance and Equipment Reports Triage" width="100%">
      <p align="center"><sub><strong>Maintenance &amp; Equipment Triage:</strong> Track blocking repairs and instructor-submitted equipment defects with review audit trails.</sub></p>
    </td>
  </tr>
</table>

---

## System Architecture

CATS keeps its stack intentionally simple and inspectable: Vanilla ES module frontend assets served directly by Express alongside a JSON REST API, strict origin/CSRF guards, Prisma ORM, and MySQL 8.

<div align="center">
  <img src="docs/assets/architecture-diagram.svg" alt="CATS System Architecture Diagram" width="100%">
</div>

Key architectural properties (detailed in [docs/architecture.md](docs/architecture.md)):
- **CSP-Safe Frontend**: Zero build step, zero inline `<script>` or `style=""` attributes, and zero JWT/credential storage in `localStorage` or `sessionStorage`.
- **Auth & Immediate Revocation**: JWT payloads bind to database `sessions` rows (`HttpOnly`, `SameSite=Lax`, `Secure` in `production`), revoking sessions immediately on logout, password change (preserving current session), role change, or account deactivation.
- **CSRF Defense**: `csrfOriginGuard` validates `Origin`/`Referer` against `CORS_ORIGIN` and requires `application/json` or `X-Requested-With: fetch` on state-changing routes.
- **Static Isolation**: Express blocks `.md` files and dotfiles from public static serving so documentation is never exposed through the webroot.

---

## Database Design

CATS runs on **MySQL 8.x (InnoDB)** with Prisma schema management and SQL-level integrity migrations (`backend/prisma/migrations/`).

<div align="center">
  <img src="docs/assets/database-er.svg" alt="CATS Database Entity-Relationship Diagram" width="100%">
</div>

How double booking is impossible at the database layer (detailed in [docs/database.md](docs/database.md)):
- `reservations.active_classroom_id` carries a unique constraint (`uq_reservations_active_classroom`).
- Migration `20261206113500_harden_reservation_check_constraint` enforces `CHECK ((status = 'ACTIVE' AND active_classroom_id IS NOT NULL AND active_classroom_id = classroom_id) OR (status IN ('RELEASED', 'CANCELLED') AND active_classroom_id IS NULL))`.
- Reservations run inside atomic Prisma transactions checking `operationalStatus` and blocking maintenance records before inserting, returning `409 Conflict` cleanly under contention.

---

## Technology Stack

| Layer | Technology | Role in CATS |
|---|---|---|
| **Frontend** | HTML5, CSS3, Vanilla JS ES Modules, Fetch API | Role-aware 11-page interface with zero framework/bundler overhead |
| **3D Visualization** | Three.js `0.160.0` + `OrbitControls` (vendored) | Offline/CSP-compliant interactive campus explorer and classroom interiors |
| **Backend API** | Node.js `>=20`, Express 4, Zod | Request validation, RBAC middleware, security headers, static hosting |
| **Security** | `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit` | Cookie sessions, CSP headers, origin CSRF guard, brute-force throttling |
| **Database & ORM** | MySQL 8.x (InnoDB), Prisma `6.6` | Relational schema, transactional locks, `CHECK` constraints, migrations |
| **Verification** | `node --test`, Supertest, custom CSP verifier | Isolated `cats_test` integration suite (22 tests) + static asset/CSP checks |

---

## Getting Started

Full step-by-step instructions and the pre-production deployment checklist live in [docs/installation.md](docs/installation.md).

### Quick Start

1. **Create separate application (`cats_db`) and test (`cats_test`) databases in MySQL 8:**
   ```sql
   CREATE DATABASE cats_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE DATABASE cats_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

2. **Install backend dependencies and configure `backend/.env`:**
   ```bash
   cd backend
   npm install
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
   Populate `DATABASE_URL`, `DATABASE_URL_TEST`, and `JWT_SECRET` in `backend/.env`. Never point `DATABASE_URL_TEST` at `cats_db`.

3. **Generate Prisma client, deploy migrations, and bootstrap the first administrator:**
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npm run bootstrap:admin
   ```

4. **Verify static frontend assets and start the server:**
   ```bash
   cd ../frontend-setup
   npm install
   npm run verify -- ../frontend

   cd ../backend
   npm run dev
   ```
   Open `http://localhost:4000/` (avoid opening HTML pages via `file://`).

### Automated Verification

```bash
# Backend + integration test suite (strictly isolated to cats_test)
cd backend
npm test

# Frontend JS syntax check (PowerShell)
Get-ChildItem ..\frontend\assets\js\*.js | ForEach-Object { node --check $_.FullName }

# Frontend CSP & local asset check
cd ..\frontend-setup
npm run verify -- ..\frontend
```

---

## Documentation Index

| Document | Contents |
|---|---|
| [docs/installation.md](docs/installation.md) | Database isolation, migrations, admin bootstrap, verification, production checklist |
| [docs/architecture.md](docs/architecture.md) | Middleware pipeline, auth/CSRF mechanics, server lifecycle, 3D data synchronization |
| [docs/database.md](docs/database.md) | ER relationships, indexes, `CHECK` constraints, session cleanup, safety guards |
| [docs/api-reference.md](docs/api-reference.md) | Complete REST endpoint reference, Zod rules, RBAC permissions, error envelope |
| [docs/roadmap.md](docs/roadmap.md) | Completed milestones, planned work, GitHub Project board workflow, repo topics |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Fork workflow, architecture constraints, database safety, PR checklist |
| [SECURITY.md](SECURITY.md) | Private vulnerability disclosure process and baseline security controls |

---

## Development Process & Attribution

CATS was designed, specified, structured, and reviewed by **Yusuf Dergu** and the student engineering team for classroom coordination at Ambo University, Woliso Campus. During development, **Antigravity** was used as an AI-assisted coding and verification tool alongside manual engineering review, testing, and repository maintenance by the authors.

## License

Released under the [MIT License](LICENSE).
