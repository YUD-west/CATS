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

## 3. Production Deployment Configuration (Vercel + Render + Managed MySQL 8)

CATS preserves its approved architecture: static Vanilla ES modules + Three.js on **Vercel** (`vercel.json`), Express + Prisma on **Render** (`render.yaml`, root `backend`), and a persistent **MySQL 8.0.16+ InnoDB** database.

### Managed MySQL 8 Requirements

- Must be a true **MySQL 8.0.16+ (InnoDB)** instance (required for `CHECK` constraints, foreign keys, `SELECT ... FOR UPDATE`, and `GET_LOCK` advisory locks — do not use MariaDB or Vitess/PlanetScale).
- Place the MySQL instance in the **same geographic region** as Render to minimize query latency.
- Append conservative pooling and TLS verification parameters to `DATABASE_URL` (URL-encode special password characters):
  `mysql://<USER>:<PASSWORD>@<HOST>:<PORT>/cats_db?connection_limit=5&pool_timeout=15&sslaccept=strict`
  *(If your MySQL provider uses a custom CA certificate, place it under `backend/prisma/certs/ca.pem` or pass `&sslcert=./certs/ca.pem` relative to `backend/prisma/`.)*
- Enable automated daily backups and perform a restore drill before importing production records.

### Render Backend Service (`Root Directory: backend`)

Configured via `render.yaml` (or matching manual Web Service settings):

| Setting | Value |
|---|---|
| **Root Directory** | `backend` |
| **Runtime** | Node `>= 20.0.0` |
| **Build Command** | `npm ci --omit=dev && npx --no-install prisma generate` |
| **Pre-Deploy Command** | `npm run prisma:deploy` *(paid plans; never run migrations on every server boot)* |
| **Start Command** | `npm start` *(runs `node src/server.js` listening on `HOST=0.0.0.0` and Render's `PORT`)* |
| **Health Check Path** | `/api/health` *(expects HTTP `200`, `{"status":"ok","database":"connected"}`)* |
| **Instances** | `1` *(avoids duplicate `setInterval` session cleanup timers)* |

Reference `backend/.env.production.example` for all required environment variables:
- `NODE_ENV=production`, `HOST=0.0.0.0`, `SHUTDOWN_TIMEOUT_MS=10000`
- `CORS_ORIGIN=https://<your-vercel-app>.vercel.app` *(exact HTTPS origin, no trailing slash)*
- `TRUST_PROXY=1` *(trusts Render's load balancer hop so direct `.onrender.com` requests cannot spoof `X-Forwarded-For`)*
- `DATABASE_URL`, `JWT_SECRET` (`>= 32` chars random hex), `JWT_EXPIRES_IN=8h`, `SESSION_RETENTION_DAYS=30`, `SESSION_CLEANUP_INTERVAL_MS=3600000`, `LOGIN_RATE_LIMIT_WINDOW_MS=900000`, `LOGIN_RATE_LIMIT_MAX=10`

### Vercel Frontend Project (`Root Directory: .`)

Configured via `vercel.json`:
1. Replace `https://replace-with-your-render-service.onrender.com/api/:path*` in `vercel.json` with your actual live Render service URL (`https://<your-service>.onrender.com/api/:path*`).
2. Deploy with **Framework Preset**: `Other`, **Root Directory**: `.`, **Build Command**: *(empty)*, **Output Directory**: `frontend` (from `vercel.json`).
3. `/api/*` requests proxy cleanly to Render, keeping `cats_session` (`HttpOnly`, `Secure`, `SameSite=Lax`) first-party on the Vercel domain while static routes receive strict CSP (`script-src 'self'`, `style-src 'self'`, `object-src 'none'`).
4. Update `CORS_ORIGIN` on Render to match your exact live Vercel `https://` origin. *(Note: official institutional university deployments require Vercel Pro under Vercel's Hobby non-commercial terms, and Render Starter `$7/mo` avoids Free-tier 30–60s cold starts and grants Shell + Pre-Deploy access.)*

### Deterministic Migrations & Initial Admin Bootstrap

1. **Apply Migrations Once per Release**:
   - On Render Starter+: `preDeployCommand: npm run prisma:deploy` applies pending migrations safely before traffic shifts.
   - On Render Free (no Pre-Deploy/Shell): run `npx prisma migrate deploy` once from a trusted workstation pointed at the TLS `DATABASE_URL` before launching traffic.
2. **Bootstrap Initial Administrator Once**:
   - On Render Starter+: open **Render → Shell** in `backend/` and run `npm run bootstrap:admin`.
   - On Render Free: run `npm run bootstrap:admin` once from your trusted workstation against the remote TLS `DATABASE_URL`. Never leave `BOOTSTRAP_ADMIN_PASSWORD` stored in Render environment variables.
