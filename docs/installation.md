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

## 3. Production Deployment Checklist

Before deploying CATS to a production server or campus intranet:

1. Set `NODE_ENV=production` so `cats_session` cookies automatically enable the `Secure` flag.
2. Terminate **HTTPS/TLS** in front of Node.js (e.g., Nginx, Caddy, or platform TLS router).
3. Configure `TRUST_PROXY=1` (or trusted proxy subnet) **only** when running behind a reverse proxy so `express-rate-limit` reads client IPs accurately without allowing header spoofing.
4. Set `CORS_ORIGIN` to the exact production origin(s) (comma-separated if multiple, no trailing slashes).
5. Rotate `JWT_SECRET`, database user credentials, and initial administrator credentials.
6. Run `npx prisma migrate deploy` (never `prisma migrate reset` or destructive commands) during release rollouts.
7. Configure automated scheduled `mysqldump` backups of `cats_db` and verify restore drills before populating production classroom inventories and teacher accounts.
