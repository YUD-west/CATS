# CATS REST API Reference

Base URL (local development): `http://localhost:4000/api`

## Authentication, Cookies & CSRF Headers

- **Authentication**: Cookie-based (`cats_session`, `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`) paired with server-side `sessions` validation.
- **CSRF Requirements on Mutating Methods (`POST`, `PUT`, `PATCH`, `DELETE`)**:
  - When a browser sends `Origin` or `Referer`, it must match `CORS_ORIGIN` (`ALLOWED_ORIGINS`).
  - Browser state-changing requests must send `Content-Type: application/json` (even with `{}` body) or header `X-Requested-With: fetch`.
- **Standard Error Envelope (`backend/src/middleware/errorHandler.js`)**:
  ```json
  {
    "error": {
      "code": "CONFLICT",
      "message": "Human-readable message",
      "details": {}
    }
  }
  ```

---

## Health

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Verifies database connectivity (`SELECT 1`). Returns `200 { status: "ok", database: "connected" }` or `503`. |

---

## Authentication (`/api/auth`)

| Method | Path | Role | Validation / Notes |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public (rate-limited) | Body: `{ email, password }`. Returns `200 { user }` and sets `cats_session` cookie. |
| `POST` | `/api/auth/logout` | Authenticated | Revokes current session in `sessions`, writes `LOGOUT` audit log, clears cookie (`200`). |
| `POST` | `/api/auth/logout-all` | Authenticated | Revokes all active sessions for current user and clears cookie (`200 { message, revokedCount }`). |
| `GET` | `/api/auth/me` | Authenticated | Returns current active user (`200 { user }`). |
| `PATCH` | `/api/auth/password` | Authenticated | Body: `{ currentPassword, newPassword }` (min 12 chars, upper/lower/digit, must differ). Revokes other sessions while keeping current session. |

---

## Dashboard (`/api/dashboard`)

| Method | Path | Role | Description |
|---|---|---|---|
| `GET` | `/api/dashboard/summary` | Authenticated | Returns role-scoped live dashboard KPIs and recent lists (`ADMIN` sees campus-wide reports/maintenance/activity; `TEACHER` sees own active reservations + room availability metrics). |

---

## Classrooms (`/api/classrooms`)

| Method | Path | Role | Validation / Query Parameters |
|---|---|---|---|
| `GET` | `/api/classrooms` | Authenticated | Query: `building`, `roomNumber`, `status` (`AVAILABLE`, `RESERVED`, `UNDER_MAINTENANCE`, `OUT_OF_SERVICE`), `minCapacity`, `minChairs`, `minComputers`, `hasProjector`, `hasBlackboard`, `condition` (`EXCELLENT`, `GOOD`, `FAIR`, `POOR`), `page` (`>=1`), `limit` (`1..100`, default `25`). |
| `GET` | `/api/classrooms/:id` | Authenticated | Path param `id` (positive int). Returns classroom, active reservation, open maintenance/reports, and counts. |
| `POST` | `/api/classrooms` | `ADMIN` | Body: `{ roomNumber, building, floor?, capacity, chairsCount, computersCount?, hasProjector?, hasBlackboard?, otherEquipment?, condition? }`. Enforces unique `(building, roomNumber)` (`409` on duplicate). |
| `PATCH` | `/api/classrooms/:id` | `ADMIN` | Partial update of classroom metadata (`at least one field required`). |
| `PATCH` | `/api/classrooms/:id/status` | `ADMIN` | Body: `{ operationalStatus: 'OPERATIONAL' | 'UNDER_MAINTENANCE' | 'OUT_OF_SERVICE', reason? }`. |
| `DELETE` | `/api/classrooms/:id` | `ADMIN` | Deletes classroom only if no reservation, maintenance, or equipment report history exists (`409` otherwise). |

---

## Reservations (`/api/reservations`)

| Method | Path | Role | Validation / Notes |
|---|---|---|---|
| `POST` | `/api/reservations` | `TEACHER` | Body: `{ classroomId, notes? }`. Atomic transaction prevents double booking (`409`) and blocks non-operational classrooms. |
| `GET` | `/api/reservations` | Authenticated | Query: `status` (`ACTIVE`, `RELEASED`, `CANCELLED`), `classroomId`, `teacherId`, `page`, `limit` (`1..100`). Scoped appropriately by role. |
| `GET` | `/api/reservations/:id` | Authenticated | Returns reservation details by ID. |
| `POST` | `/api/reservations/:id/release` | `TEACHER` | Releases the authenticated teacher's own active reservation (`403`/`409` if owned by another teacher or not active). |
| `POST` | `/api/reservations/:id/intervene` | `ADMIN` | Body: `{ reason }` (min `5` chars, max `1000`). Force-cancels an active reservation with audit trail. |

---

## Maintenance (`/api/maintenance`)

All maintenance endpoints require `ADMIN`.

| Method | Path | Role | Validation / Notes |
|---|---|---|---|
| `GET` | `/api/maintenance` | `ADMIN` | Query: `classroomId`, `status` (`REPORTED`, `IN_PROGRESS`, `RESOLVED`), `isBlocking` (`true`/`false`), `page`, `limit` (`1..100`). |
| `POST` | `/api/maintenance` | `ADMIN` | Body: `{ classroomId, title, description, assignedTo?, isBlocking?, status?: 'REPORTED' | 'IN_PROGRESS' }`. |
| `PATCH` | `/api/maintenance/:id` | `ADMIN` | Body: `{ status?, assignedTo?, resolutionNotes?, isBlocking?, reason? }`. Transitions blocking holds cleanly while preserving explicit `OUT_OF_SERVICE` state. |

---

## Equipment Reports (`/api/equipment-reports`)

| Method | Path | Role | Validation / Notes |
|---|---|---|---|
| `GET` | `/api/equipment-reports` | Authenticated | Query: `classroomId`, `status` (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`), `page`, `limit` (`1..100`). |
| `POST` | `/api/equipment-reports` | Authenticated | Body: `{ classroomId, equipmentItem, issueType: 'DAMAGED' | 'MISSING' | 'MALFUNCTIONING' | 'OTHER', description }`. |
| `PATCH` | `/api/equipment-reports/:id` | `ADMIN` | Body: `{ status?, adminNotes? }` (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`). |

---

## History & Audit Logs (`/api/history`)

| Method | Path | Role | Validation / Notes |
|---|---|---|---|
| `GET` | `/api/history/reservations` | Authenticated | Query: `status`, `classroomId`, `teacherId`, `page`, `limit`. |
| `GET` | `/api/history/audit` | `ADMIN` | Query: `classroomId`, `actorId`, `entityType`, `action`, `from` (date), `to` (date), `page`, `limit` (`1..100`). |

---

## User Management (`/api/users`)

All user management endpoints require `ADMIN`. Public self-registration does not exist.

| Method | Path | Role | Validation / Notes |
|---|---|---|---|
| `GET` | `/api/users` | `ADMIN` | Lists registered users (`passwordHash` is never returned). |
| `POST` | `/api/users` | `ADMIN` | Body: `{ fullName, email, password, role: 'ADMIN' | 'TEACHER', department?, confirmAdminCreation?, currentAdminPassword? }`. Creating an `ADMIN` requires `confirmAdminCreation: true` and `currentAdminPassword`. |
| `PATCH` | `/api/users/:id` | `ADMIN` | Body: `{ fullName?, department?, role?, isActive? }`. Role changes or deactivation revoke active user sessions immediately. |
