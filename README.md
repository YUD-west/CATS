# CATS — Classroom Availability Tracking System

CATS is a role-based web application built for **Ambo University, Woliso Campus** to track live classroom availability, handle single-active-room teacher reservations, coordinate equipment issue reports and maintenance holds, and keep an auditable record of campus room changes.

## The Problem

Checking room availability across multi-floor campus buildings often wastes lecture time when instructors rely on printed timetables or walk room-to-room only to find an occupied room, damaged projector, or unscheduled repair work. At the same time, campus administrators need a reliable way to mark rooms under maintenance, intervene on stale reservations, and see why a room's status changed without relying on spreadsheets or informal messages.

CATS solves this by making **one source of truth in MySQL** visible across both standard operational tables and interactive 3D campus/room views.

## Features

### Teacher Workflow
- **Dashboard Summary**: Live counts for available, reserved, and unavailable rooms alongside the signed-in teacher's active reservations and recent campus activity.
- **Classroom Search & Deep Links**: Filter rooms by search query, building, availability status, minimum capacity, or projector availability (`classrooms.html`), inspect classroom details in a modal, and navigate directly between pages via query links (`?room=`, `?classroomId=`, `?reservationId=`).
- **Concurrency-Safe Reservations**: Reserve any `AVAILABLE` classroom with an optional note and release your own active reservation when done (`POST /api/reservations`, `POST /api/reservations/:id/release`). Database uniqueness and transaction row locks prevent double booking and block reservations while a room is `UNDER_MAINTENANCE` or `OUT_OF_SERVICE`.
- **Equipment Issue Reporting**: Submit `DAMAGED`, `MISSING`, `MALFUNCTIONING`, or `OTHER` equipment reports directly from classroom details or the 3D interior viewer (`POST /api/equipment-reports`).
- **3D Campus Explorer & Interior Viewer**:
  - Browse campus buildings and floors in 3D (`campus-explorer.html`), toggle exploded or isolated floor views, filter room markers synced live to DB status, and switch cleanly between desktop, tablet, and mobile viewports (with fallback list navigation if WebGL is unavailable and support for `prefers-reduced-motion`).
  - Open an interior 3D preview (`classroom-interiors.html`) reflecting each classroom's database equipment flags (`hasProjector`, `hasBlackboard`, chair/computer counts) with quick Teacher Reserve and Equipment Report actions.
- **Personal Account Settings**: View reservation history and manage password changes (`PATCH /api/auth/password`, preserving the current session while revoking others), single-device sign-out, or sign-out across all devices.

### Administrator Workflow
- **Classroom Inventory CRUD & Status Control**: Create, edit, and safely delete classrooms (deletion is blocked when reservations, maintenance records, or equipment reports exist), or change operational status (`OPERATIONAL`, `UNDER_MAINTENANCE`, `OUT_OF_SERVICE`).
- **Maintenance & Equipment Triage**: Log maintenance records (`REPORTED` → `IN_PROGRESS` → `RESOLVED`), review open equipment reports (`OPEN` → `ACKNOWLEDGED` → `RESOLVED`), and verify reporter/reviewer/resolution timestamps.
- **Reservation Oversight & Intervention**: Filter reservations across classrooms and teachers, inspect full reservation notes/metadata, and release stuck reservations with a mandatory intervention reason (`POST /api/reservations/:id/intervene`).
- **User & Role Governance**: Provision teachers and administrators (creating an `ADMIN` requires explicit `confirmAdminCreation` and current admin password re-verification), search/filter users by role and status, and deactivate accounts or change roles with immediate session revocation. There is no public self-registration endpoint.
- **Audit Log Inspection**: Filter append-only audit logs by actor, action hint, entity type, or date range (`history.html`).

### 3D Scope Note
The 3D gate, academic building shell, floor marker slots (`frontend/assets/js/campusLayout.js`), and interior room layouts (`frontend/assets/js/classroomInterior.js`, which caps rendered chairs at 54 and computers at 12) use **illustrative 3D geometry** connected to **live MySQL room status, capacity, and equipment records**—they are visual navigation aids rather than exact architectural CAD drawings. `woliso-campus-aerial-2.jpg` is optional and can be supplied in `frontend/assets/images/` if a second aerial backdrop is added later.

## Architecture & Technology Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript ES modules, Fetch API, and locally vendored Three.js (`three@0.160.0` + `OrbitControls`). Served directly by Express with strict Helmet CSP (`script-src 'self'`), no inline scripts/styles, and no JWT storage in `localStorage`/`sessionStorage`.
- **Backend**: Node.js (`>=20`), Express 4, Zod schema validation, `bcryptjs`, `jsonwebtoken`, `cookie-parser`, Helmet, CORS, and `express-rate-limit`.
- **Database & ORM**: MySQL 8.x (InnoDB) with Prisma (`@prisma/client`), versioned SQL migrations, and MySQL `CHECK` constraints enforcing valid reservation and operational states.
- **Authentication & CSRF**: Signed JWT bound to persisted `sessions` table rows inside `HttpOnly`, `SameSite=Lax` cookies (`Secure` when `NODE_ENV=production`), paired with `Origin`/`Referer` + `X-Requested-With: fetch` / JSON CSRF protection on state-changing routes.

## Repository Structure

```text
CATS/
├── backend/
│   ├── .env.example              # Environment template (copied to backend/.env)
│   ├── package.json
│   ├── prisma/
│   │   ├── schema.prisma         # MySQL 8 schema (7 core tables)
│   │   └── migrations/           # Initial schema + CHECK constraint hardening
│   ├── src/
│   │   ├── app.js                # Express app, security headers, API routes, static mount
│   │   ├── server.js             # HTTP server, graceful shutdown, session cleanup scheduler
│   │   ├── config/               # Zod-validated env loader & Prisma client
│   │   ├── controllers/          # HTTP request/response adapters
│   │   ├── middleware/           # Auth, RBAC, CSRF/CORS, Helmet, rate limiter, Zod validate
│   │   ├── routes/               # REST API route definitions
│   │   ├── scripts/              # One-time CLI admin bootstrap & session cleanup utility
│   │   ├── services/             # Transactional business logic & audit logging
│   │   ├── utils/                # Error classes, async wrapper, status helper
│   │   └── validators/           # Zod request schemas
│   └── tests/                    # Node test runner + Supertest suite (against cats_test)
├── frontend/
│   ├── *.html                    # 11 application pages (role-aware shell)
│   └── assets/
│       ├── css/                  # App and 3D interior stylesheets
│       ├── images/               # Campus photography assets
│       ├── js/                   # Modular Vanilla JS UI + Three.js controllers
│       └── vendor/three/         # Locally vendored Three.js 0.160.0 ESM files
├── frontend-setup/               # Tooling kept outside webroot (Three.js vendor + verify script)
├── CONTRIBUTING.md
├── LICENSE
└── SECURITY.md
```

## Getting Started

### Prerequisites
- **Node.js** `>= 20.0.0` and `npm`
- **MySQL 8.x** with InnoDB enabled

### 1. Create Databases
Create two separate databases in MySQL—one for application use (`cats_db`) and an isolated one for automated tests (`cats_test`):

```sql
CREATE DATABASE cats_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE cats_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

> **Important:** Never point `DATABASE_URL_TEST` at `cats_db`. The test suite resets `cats_test` between test cases and includes a runtime guard in `backend/src/config/env.js` that aborts if tests target anything other than `cats_test`.

### 2. Install Backend Dependencies & Configure Environment

```bash
cd backend
npm install
cp .env.example .env
```

Generate a random secret (minimum 32 characters) and update `backend/.env`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Fill in `DATABASE_URL`, `DATABASE_URL_TEST`, and `JWT_SECRET` in `backend/.env`.

### 3. Generate Prisma Client & Apply Migrations

From `backend/`:

```bash
npx prisma generate
npx prisma migrate deploy
```

If you also intend to run the automated test suite against `cats_test`, apply migrations to `cats_test` as well (using `DATABASE_URL` pointed temporarily to `cats_test` during migration, or via your local MySQL test setup).

### 4. Provision the Initial Administrator

CATS disables public sign-up. Run the advisory-locked CLI bootstrapper once from `backend/`:

```bash
npm run bootstrap:admin
```

You can answer the interactive prompts or set `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, and `BOOTSTRAP_ADMIN_PASSWORD` (minimum 12 characters with uppercase, lowercase, and a digit).

### 5. Three.js Vendored Assets (Optional Refresh)

The vendored `three.module.js` and `OrbitControls.js` (`three@0.160.0`) are already included under `frontend/assets/vendor/three/` to satisfy strict CSP without CDNs. To re-vendor or update them later:

```bash
cd frontend-setup
npm install
npm run setup -- ../frontend
```

### 6. Start the Server

From `backend/`:

```bash
npm run dev    # development (auto-reload with node --watch)
# or
npm start      # standard start
```

Open `http://localhost:4000/` in a browser (use HTTP over localhost rather than `file://` so session cookies and origin CSRF checks work correctly).

## Environment Configuration

All variables are loaded from `backend/.env` and validated at startup by `backend/src/config/env.js`:

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test`, or `production` (enables `Secure` session cookies in `production`). |
| `PORT` | `4000` | Port for Express API and static frontend server (`1–65535`). |
| `CORS_ORIGIN` | `http://localhost:4000` | Comma-separated allowed browser origins for CORS and CSRF origin checks. |
| `TRUST_PROXY` | `false` | Set to `1` (or trusted subnet) only behind a reverse proxy; keep `false` when exposed directly. |
| `DATABASE_URL` | *(required)* | MySQL connection string (`mysql://...`) for application data (`cats_db`). |
| `DATABASE_URL_TEST` | *(optional except in test)* | Isolated MySQL URL targeting `cats_test` only. |
| `JWT_SECRET` | *(required)* | Signing key for session tokens (`>= 32` chars; cannot contain `CHANGE_ME`). |
| `JWT_EXPIRES_IN` | `8h` | Session lifetime (`<number><s\|m\|h\|d>`, e.g., `8h`, `7d`). |
| `SESSION_RETENTION_DAYS` | `30` | Days before expired/revoked `sessions` rows are eligible for batch cleanup. |
| `SESSION_CLEANUP_INTERVAL_MS` | `3600000` | Background cleanup interval in ms (`0` disables; disabled automatically in `NODE_ENV=test`). |
| `LOGIN_RATE_LIMIT_WINDOW_MS` | `900000` | Rate-limit window for `POST /api/auth/login` in ms (default 15 minutes). |
| `LOGIN_RATE_LIMIT_MAX` | `10` | Max login attempts per IP per window. |
| `BOOTSTRAP_ADMIN_*` | *(optional)* | Non-interactive inputs for `npm run bootstrap:admin` (`NAME`, `EMAIL`, `PASSWORD`). |

## Verification & Testing

- **Backend & Integration Suite** (runs exclusively against `cats_test`):
  ```bash
  cd backend
  npm test
  ```
- **Frontend Static CSP & Asset Check** (validates zero inline scripts/handlers/styles, no web storage usage, valid relative imports, and local assets):
  ```bash
  cd frontend-setup
  npm run verify -- ../frontend
  ```

## Development Process & AI Tool Attribution

CATS was planned, specified, architected, and reviewed by Yusuf Dergu and the student development team for Woliso Campus classroom operations. During implementation, integration, verification, and documentation, **Antigravity** was used as an AI-assisted development tool alongside manual testing, schema/code review, and repository maintenance by the authors.

## Contributing, Security & License

- Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md)
- Security reporting and disclosure: see [SECURITY.md](SECURITY.md)
- License: [MIT](LICENSE)
