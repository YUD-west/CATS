# CATS System Architecture

CATS follows a single-origin, server-rendered static frontend paired with an Express REST API and Prisma/MySQL 8 persistence layer.

![CATS System Architecture](assets/architecture-diagram.svg)

## Request & Security Pipeline

Every HTTP request enters `backend/src/app.js` (directly in local dev via `backend/src/server.js`, or via `api/index.js` on Vercel Serverless Functions) in the following order:

1. **Reverse-Proxy Configuration (`app.set('trust proxy', env.TRUST_PROXY)`)**: Controlled by `TRUST_PROXY` (`false` locally, automatically defaulting to `1` on Vercel when `VERCEL` is set) so rate-limit buckets and IP auditing reflect the real client IP without allowing header spoofing.
2. **HTTP Security Headers (`securityHeaders`)**: Configured via Helmet in `backend/src/middleware/security.js` with `defaultSrc: ["'self'"]`, `baseUri: ["'self'"]`, `formAction: ["'self'"]`, `frameAncestors: ["'self'"]`, `objectSrc: ["'none'"]`, `scriptSrc: ["'self'"]`, `scriptSrcAttr: ["'none'"]`, `styleSrc: ["'self'"]`, `imgSrc: ["'self'", 'data:']`, and `connectSrc: ["'self'"]`. On Vercel, static assets receive matching security headers via `vercel.json`.
3. **CORS Allowlist (`corsMiddleware`)**: Validates request `Origin` against comma-separated `ALLOWED_ORIGINS` (`CORS_ORIGIN`) with `credentials: true`.
4. **Cookies & JSON Parsing**: `cookieParser()` + `express.json({ limit: '1mb' })`.
5. **CSRF Origin Guard (`csrfOriginGuard` on `/api`)**: For `POST`, `PUT`, `PATCH`, and `DELETE`, validates `Origin` or `Referer` against `ALLOWED_ORIGINS` and requires `Content-Type: application/json` or `X-Requested-With: fetch` on browser-originated requests.
6. **Health Probe (`GET /api/health`)**: Runs `SELECT 1` via Prisma, returning `200 { status: 'ok', database: 'connected' }` or `503 { status: 'degraded', database: 'unavailable' }`.
7. **REST Routers (`/api/*`) & Serverless Cron (`/api/cron`)**:
   - `/api/auth`, `/api/dashboard`, `/api/classrooms`, `/api/reservations`, `/api/maintenance`, `/api/equipment-reports`, `/api/history`, `/api/users`
   - `/api/cron/cleanup-sessions`: Protected by timing-safe `CRON_SECRET` Bearer verification for scheduled Vercel Cron session cleanup.
   - Each protected route passes through `authenticate` (verifying JWT + checking that the `sessions` row is unrevoked, unexpired, and the user is active), optional `requireRole('ADMIN' | 'TEACHER')`, and Zod `validate(...)` schemas.
   - Login throttling combines in-memory `express-rate-limit` (`rateLimit.js`) with shared MySQL `audit_logs` failure checks (`checkSharedLoginFailureLimit`) across ephemeral serverless instances.
8. **Static Webroot & Markdown Protection**:
   - Explicitly blocks `.md` files (`404 Not Found`) before mounting `express.static` on `frontend/` with `dotfiles: 'ignore'` (skipped when `serveStatic: false` / running on Vercel where CDN serves `frontend/` statically).
   - Unknown `/api/*` paths return structured JSON `404` (`NOT_FOUND`).
9. **Normalized Error Handling (`errorHandler.js`)**: Converts `AppError`, Prisma errors (`P2002` → `409`, `P2003` → `409`, `P2025` → `404`), MySQL check-constraint errors (`3819` → `409`), and malformed JSON errors (`entity.parse.failed` → `400`) into `{ error: { code, message, details? } }`.

## Server Lifecycle, Connection Reuse & Background Jobs

- **Local persistent mode**: `backend/src/server.js` connects Prisma, schedules periodic expired/revoked session cleanup via `startSessionCleanupScheduler()` (disabled automatically when `NODE_ENV=test`), and attaches `SIGINT`/`SIGTERM` graceful shutdown handlers.
- **Vercel serverless mode**: `api/index.js` imports the Express app without calling `app.listen()`. `backend/src/config/prisma.js` caches the singleton `PrismaClient` globally across warm invocations and configures `connection_limit=1&pool_timeout=15` when `VERCEL` is set; Vercel Cron invokes `GET /api/cron/cleanup-sessions` daily at `03:00 UTC`.
- Initial administrator provisioning runs exclusively through `npm run bootstrap:admin` (`backend/src/scripts/bootstrapAdmin.js`) using a MySQL advisory lock (`GET_LOCK('cats_bootstrap_admin', 5)`) so only one initial admin can be bootstrapped safely.

## Frontend Architecture

- **No Framework / Zero Build Step**: 11 HTML5 pages paired with Vanilla ES modules under `frontend/assets/js/`.
- **Centralized API & Auth Shell**: `api.js` enforces `credentials: 'include'`, `X-Requested-With: fetch`, and automatic redirect to `login.html` on `401`. `layout.js` mounts the role-aware header (`Users` visible only to `ADMIN`).
- **CSP-Compliant 3D Integration**: Three.js `0.160.0` (`three.module.js` and `OrbitControls.js` with rewritten local import) is vendored under `frontend/assets/vendor/three/`.
- **Live Data vs. Illustrative Geometry**:
  - Live database status drives marker colors (`AVAILABLE` `#1b6b4a`, `RESERVED` `#c58b14`, `UNDER_MAINTENANCE` `#d9731a`, `OUT_OF_SERVICE` `#8b2e3b`), room lists, filters, reservations, and interior equipment visibility (`hasProjector`, `hasBlackboard`, chair/computer counts).
  - Building shells, campus gate proportions, floor marker slots (`8` slots/floor in `campusLayout.js`), and interior room geometry (`8m × 12m × 3.4m`, visually capped at `54` chairs and `12` computers in `classroomInterior.js`) are illustrative 3D templates rather than architectural CAD measurements.
