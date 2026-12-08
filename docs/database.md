# CATS Database Schema & Integrity Guide

CATS uses **MySQL 8.x (InnoDB)** managed by **Prisma** (`backend/prisma/schema.prisma`) and versioned SQL migrations (`backend/prisma/migrations/`).

![CATS Database ER Diagram](assets/database-er.svg)

## Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o{ sessions : "has"
    users ||--o{ reservations : "reserves (teacher_id)"
    users ||--o{ reservations : "intervenes (intervened_by_id)"
    users ||--o{ maintenance_records : "reports"
    users ||--o{ equipment_reports : "reports / reviews"
    users ||--o{ audit_logs : "performs"
    classrooms ||--o{ reservations : "booking history"
    classrooms ||--o| reservations : "active lock (active_classroom_id)"
    classrooms ||--o{ maintenance_records : "maintenance history"
    classrooms ||--o{ equipment_reports : "equipment issues"
    classrooms ||--o{ audit_logs : "audit target"
```

## Core Tables & Constraints

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `users` | `ADMIN` & `TEACHER` accounts (`bcryptjs` hash) | `UNIQUE (email)`, `INDEX (role, is_active)` |
| `sessions` | Server-side revocable login sessions (`UUID` PK) | `FK user_id -> users(id) ON DELETE CASCADE`, `INDEX (user_id, revoked_at)`, `INDEX (expires_at)` |
| `classrooms` | Physical room inventory & operational state | `UNIQUE (building, room_number)`, indexes on `operational_status`, `building`, `capacity`, `chairs_count` |
| `reservations` | Teacher classroom bookings & admin interventions | `UNIQUE (active_classroom_id)`, `CHECK chk_reservations_active_classroom`, `FK classroom_id / teacher_id ON DELETE RESTRICT` |
| `maintenance_records` | Repair workflows (`REPORTED`, `IN_PROGRESS`, `RESOLVED`) | `INDEX (classroom_id, status, is_blocking)`, `INDEX (status, reported_at)`, `ON DELETE RESTRICT` |
| `equipment_reports` | Classroom equipment defects/missing items | `INDEX (classroom_id, status)`, `INDEX (reported_by_id)`, `ON DELETE RESTRICT` |
| `audit_logs` | Append-only operational & security history | `FK actor_id / classroom_id ON DELETE SET NULL`, `INDEX (entity_type, entity_id)`, `INDEX (classroom_id, created_at)` |

## Concurrency & State Invariants

1. **Single Active Reservation Guarantee**:
   - The `reservations` table carries a nullable `active_classroom_id` column with unique index `uq_reservations_active_classroom`.
   - When `status = 'ACTIVE'`, `active_classroom_id` must equal `classroom_id`. When `RELEASED` or `CANCELLED`, `active_classroom_id` must be `NULL`.
   - This is enforced at the database engine level by migration `20261206113500_harden_reservation_check_constraint`:
     ```sql
     CHECK (
       (`status` = 'ACTIVE' AND `active_classroom_id` IS NOT NULL AND `active_classroom_id` = `classroom_id`)
       OR
       (`status` IN ('RELEASED', 'CANCELLED') AND `active_classroom_id` IS NULL)
     )
     ```
2. **Classroom Lifecycle Protection**:
   - Classrooms with linked `reservations`, `maintenance_records`, or `equipment_reports` cannot be deleted (`ON DELETE RESTRICT` + service-level guards), preserving operational history.
   - `audit_logs` foreign keys use `ON DELETE SET NULL` so audit trails remain intact even if referenced entities are later removed.
3. **Session Cleanup Safety**:
   - `backend/src/scripts/cleanupSessions.js` deletes only expired or previously revoked rows from `sessions` older than `SESSION_RETENTION_DAYS` in bounded batches (1,000–5,000 rows) and never touches `audit_logs`.

## Environment Isolation (`cats_db` vs `cats_test`)

- `backend/src/config/env.js` inspects `DATABASE_URL` and `DATABASE_URL_TEST`.
- When `NODE_ENV=test`, `assertTestDatabaseSafety` requires `DATABASE_URL_TEST` to point strictly to database `cats_test` and differ from `DATABASE_URL`, preventing automated tests from touching `cats_db`.
