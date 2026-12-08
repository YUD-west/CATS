# CATS Development Roadmap & Project Organization

This roadmap reflects completed engineering milestones alongside planned operational improvements for controlled production rollouts.

## Completed Milestones

### Core Platform & Security Foundation
- [x] MySQL 8.x InnoDB schema across 7 normalized tables (`prisma/schema.prisma`)
- [x] SQL `CHECK` constraint (`chk_reservations_active_classroom`) and unique active reservation locking
- [x] Advisory-locked CLI initial administrator bootstrap (`npm run bootstrap:admin`)
- [x] `HttpOnly` JWT + DB-backed revocable session lifecycle, rate limiting, Helmet CSP, and `csrfOriginGuard`
- [x] Isolated `cats_test` verification suite (`22` automated backend & integration tests)

### Frontend & Interactive 3D Campus Showcase
- [x] CSP-compliant Vanilla ES module multi-page application (11 HTML pages)
- [x] Interactive 3D Campus Explorer (`three@0.160.0`) with building/floor selection, exploded floor view, and live room markers
- [x] Interactive 3D Classroom Interior Viewer dynamically synced to projector, blackboard, chair, and computer counts
- [x] Cross-page deep links (`?room=`, `?classroomId=`, `?reservationId=`) and shared pagination lookups
- [x] Reservations filters, optional notes, admin intervention reasons, and interior Teacher Reserve + equipment reporting
- [x] Maintenance & history filters (`Reset` controls, audit action hints), User Search/Role/Status filters, and modal feedback notice layering (`#detailStatusNotice`)

### Open-Source & CI Readiness
- [x] Repository documentation (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, MIT `LICENSE`, developer guides)
- [x] GitHub Actions CI running syntax/CSP verification and backend integration tests against MySQL 8

---

## Planned & Backlog Work

### Short-Term Operational Enhancements
- [ ] **Bulk Classroom CSV / JSON Import**: Admin CLI or authenticated import tool to onboard multi-building university inventories without manual single-room form entry
- [ ] **Automated Database Backup & Restore Verification Scripts**: Documented `mysqldump` cron/systemd templates and tested restore playbooks
- [ ] **Aerial Reference Asset #2**: Add `frontend/assets/images/woliso-campus-aerial-2.jpg` if campus photography is supplied
- [ ] **Production Deployment Packaging**: Add hardened `Dockerfile`, `docker-compose.yml` / Nginx reverse-proxy template with `TRUST_PROXY=1` and TLS guidance

### 3D & UX Enhancements
- [ ] **3D GPU Resource Disposal & On-Demand Render Loop**: Track and dispose Three.js geometries/materials cleanly across view transitions and pause animation frames when the browser tab is hidden
- [ ] **Per-Room Surveyed Floor Coordinates**: Populate exact `roomSlots` coordinates in `campusLayout.js` when campus architectural floor plans are mapped
- [ ] **WebSocket / Polling Live Refresh**: Optional real-time status refresh badge on dashboards and 3D views during peak class-change hours

---

## Recommended GitHub Project Board Setup

When organizing issues and pull requests in a **GitHub Project** (Table / Board view), use four status columns matching our workflow:

| Column | Purpose |
|---|---|
| **Backlog** | Proposed enhancements, bulk import tools, and 3D floor-plan refinements |
| **Ready / Triaged** | Verified bugs or scoped tasks with reproduction steps and security review |
| **In Progress** | Active pull requests targeting `main` with `cats_test` verification attached |
| **Verified & Done** | PRs passing CI (`npm test` + `verify-frontend.mjs`) and merged |

### Recommended Repository Topics
`campus-management`, `classroom-tracking`, `nodejs`, `express`, `prisma`, `mysql`, `threejs`, `vanilla-js`, `education-software`, `ambo-university`
