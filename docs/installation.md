# CATS Installation & Operations Guide

## Prerequisites

- **Node.js** `>= 20.0.0` (verified on Node `v24.x` / `>=20` engines requirement)
- **MySQL** `8.x` with InnoDB storage engine
- **npm** (bundled with Node.js)

---

## 1. Local Development Setup

### Clone & Install Dependencies

```bash
git clone <your-fork-or-repo-url>
cd CATS/backend
npm install
```

### Create Isolated Databases

Create both the application database (`cats_db`) and the automated test database (`cats_test`) with separate least-privilege users if desired:

```sql
CREATE DATABASE cats_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE cats_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### Configure Environment (`backend/.env`)

Copy `backend/.env.example` to `backend/.env`:

```bash
cp .env.example .env
```

Generate a cryptographically random `JWT_SECRET` (minimum 32 characters; cannot contain `CHANGE_ME`):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Update `DATABASE_URL`, `DATABASE_URL_TEST`, and `JWT_SECRET` in `backend/.env`.

### Generate Prisma Client & Deploy Migrations

```bash
# From CATS/backend
npx prisma generate
npx prisma migrate deploy
```

To prepare `cats_test` for the integration suite, deploy the same migrations against `cats_test` as well:

```bash
# PowerShell example targeting cats_test once for schema setup
$env:DATABASE_URL="mysql://cats_test:CHANGE_ME@127.0.0.1:3306/cats_test"
npx prisma migrate deploy
```

### Provision the Initial Administrator

Public registration is disabled. Run the CLI bootstrap script once from `CATS/backend`:

```bash
npm run bootstrap:admin
```

You will be prompted interactively for Full Name, Email, and Password (at least 12 characters containing uppercase, lowercase, and numeric characters), or you can supply `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, and `BOOTSTRAP_ADMIN_PASSWORD` in non-interactive shells.

### Verify Vendored Three.js Assets

Three.js `0.160.0` is already vendored under `frontend/assets/vendor/three/` to comply with Helmet's strict `script-src 'self'` CSP policy. To refresh or verify static frontend integrity:

```bash
cd ../frontend-setup
npm install
npm run verify -- ../frontend
```

Optional image asset: placing `woliso-campus-aerial-2.jpg` inside `frontend/assets/images/` enables the second aerial reference image in the Campus Explorer reference modal.

### Start the Server

```bash
cd ../backend
npm run dev    # development watch mode
# or
npm start      # standard node process
```

Access the application at `http://localhost:4000/`. Avoid opening HTML files directly via `file://` because `csrfOriginGuard` and `HttpOnly` cookies require matching HTTP/HTTPS origins.

---

## 2. Running Automated Checks

```bash
# Backend + integration test suite (strictly targets cats_test)
cd CATS/backend
npm test

# Frontend JavaScript syntax check (PowerShell)
Get-ChildItem ..\frontend\assets\js\*.js | ForEach-Object { node --check $_.FullName }

# Frontend static CSP & asset verification
cd ..\frontend-setup
npm run verify -- ..\frontend
```

---

## 3. Production Deployment Configuration (Vercel Full-Stack + Managed MySQL 8)

CATS runs both its static frontend and its Express REST API inside a single **Vercel** project (`vercel.json` + `api/index.js`), backed by an external **Managed MySQL 8.0.16+ InnoDB** database. *(Legacy `render.yaml` remains untouched for reference if an always-on Express container is ever preferred.)*

### Managed MySQL 8 Requirements

- Must be a true **MySQL 8.0.16+ (InnoDB)** instance (required for `CHECK` constraints, foreign keys, `SELECT ... FOR UPDATE`, and `GET_LOCK` advisory locks — do not use MariaDB or Vitess/PlanetScale).
- Place the MySQL instance in the **same geographic region** as your Vercel Serverless Function region to minimize connection and query latency.
- Append serverless-safe pooling and strict TLS parameters to `DATABASE_URL` (URL-encode special password characters; `backend/src/config/prisma.js` also auto-applies `connection_limit=1&pool_timeout=15` on Vercel if omitted):
  `mysql://<USER>:<PASSWORD>@<HOST>:<PORT>/cats_db?connection_limit=1&pool_timeout=15&sslaccept=strict`
  *(If your MySQL provider uses a custom CA certificate, place it under `backend/prisma/certs/ca.pem` or pass `&sslcert=./certs/ca.pem` relative to `backend/prisma/`.)*
- Choose a MySQL plan whose `max_connections` covers concurrent Vercel function executions × `1` connection each (plus migrations/admin tools). Enable automated daily backups and test restoration before importing production records.

### Vercel Full-Stack Project (`Root Directory: .`)

Configured via `vercel.json`, `package.json`, and `api/index.js`:

| Setting | Value |
|---|---|
| **Framework Preset** | `Other` |
| **Root Directory** | `.` *(repository root)* |
| **Install Command** | `npm --prefix backend ci --omit=dev` *(installs pinned `prisma` `6.19.3` & `@prisma/client` without `devDependencies`)* |
| **Build Command** | `npm --prefix backend run prisma:generate` *(generates Linux `rhel-openssl-3.0.x` + native Prisma query engines)* |
| **Output Directory** | `frontend` *(serves the 11 HTML5 pages + Vanilla ES modules + vendored Three.js statically)* |
| **Serverless Entrypoint** | `api/index.js` *(re-exports Express `app` from `backend/src/app.js`; never calls `app.listen()`)* |
| **API Routing** | `/api/(.*)` → `/api/index.js` *(no cross-domain proxy; first-party cookies work cleanly)* |
| **Function Timeout** | `maxDuration: 30` seconds on `api/index.js` |
| **Session Cleanup Cron** | Daily `0 3 * * *` → `GET /api/cron/cleanup-sessions` *(authenticated with `CRON_SECRET` Bearer token)* |

Reference `backend/.env.production.example` for all required Vercel Environment Variables:
- `NODE_ENV=production`
- `CORS_ORIGIN=https://<your-vercel-domain>.vercel.app` *(exact HTTPS origin, no trailing slash; include your custom domain if attached)*
- `TRUST_PROXY=1` *(defaults automatically to `1` on Vercel so `express-rate-limit` & login auditing see Vercel's forwarded client IP)*
- `DATABASE_URL` *(TLS MySQL 8 URI with `connection_limit=1&pool_timeout=15&sslaccept=strict`)*
- `JWT_SECRET` (`>= 32` chars random hex), `JWT_EXPIRES_IN=8h`
- `CRON_SECRET` (`>= 16` chars random hex — required when `VERCEL` is set so Vercel Cron can call `/api/cron/cleanup-sessions` securely)
- Optional tuning: `SESSION_RETENTION_DAYS=30`, `LOGIN_RATE_LIMIT_WINDOW_MS=900000`, `LOGIN_RATE_LIMIT_MAX=10`

### Serverless Protections Preserved

- **Shared Brute-Force Rate Limiting**: `backend/src/middleware/rateLimit.js` keeps `express-rate-limit` per warm container AND queries MySQL `audit_logs` (`LOGIN_FAILED`, `LOGIN_BLOCKED_INACTIVE`) across all ephemeral Vercel function instances so attackers cannot bypass failed-login throttling across cold starts. *(Malformed 400 login requests still hit per-container `express-rate-limit`.)*
- **Concurrency & Locking**: Reservations retain Prisma `$transaction`, `SELECT ... FOR UPDATE`, MySQL advisory locks (`GET_LOCK`/`RELEASE_LOCK`), and `uq_reservations_active_classroom` against your external MySQL 8 server.
- **Compliance & Plan Limits**: Vercel Hobby caps serverless functions (`maxDuration <= 60s`), limits Cron jobs (`0 3 * * *` is daily-compatible), and permits non-commercial projects only; institutional/university production deployments must use **Vercel Pro**.

### Deterministic Migrations & Initial Admin Bootstrap

1. **Apply Migrations Once per Release** (from a trusted workstation or CI pipeline with network/TLS access to the external MySQL server — never run `migrate deploy` inside serverless requests):
   ```bash
   cd backend
   DATABASE_URL="mysql://..." npx prisma migrate deploy
   ```
2. **Bootstrap Initial Administrator Once** (uses `GET_LOCK('cats_bootstrap_admin', 5)` — never leave `BOOTSTRAP_ADMIN_PASSWORD` saved in Vercel environment variables):
   ```bash
   cd backend
   DATABASE_URL="mysql://..." BOOTSTRAP_ADMIN_EMAIL="..." BOOTSTRAP_ADMIN_NAME="..." BOOTSTRAP_ADMIN_PASSWORD="..." npm run bootstrap:admin
   ```
