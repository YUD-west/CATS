# Contributing to CATS

Thank you for helping improve CATS (Classroom Availability Tracking System). This document outlines how to set up a local development environment safely, run tests, and submit changes.

## Fork and Branch Workflow

1. Fork this repository on GitHub and clone your fork locally.
2. Create a topic branch from `main` for your change (for example, `fix/reservation-filter` or `docs/setup-notes`).
3. Keep pull requests focused on one change with clear commit messages and verification notes.

## Development Rules

### Architecture Boundaries
- Keep the existing stack: **HTML5 / CSS3 / Vanilla JavaScript ES modules** on the frontend, **Node.js + Express + Zod** on the backend, and **Prisma + MySQL 8 (InnoDB)** for persistence.
- Do not introduce frontend frameworks (`React`, `Vue`, `Angular`) or browser build bundlers without prior maintainer agreement.
- Do not add inline `<script>`, inline event handlers, inline `style=""` attributes, or `localStorage`/`sessionStorage` token usage in frontend HTML/JS—the backend Helmet Content Security Policy strictly enforces `script-src 'self'`.
- Three.js (`three@0.160.0`) is vendored locally in `frontend/assets/vendor/three/` via `frontend-setup/`. Do not point `<script>` tags at external CDNs.

### Database Safety
- Always maintain two separate MySQL 8 databases locally: `cats_db` for development and `cats_test` for automated tests.
- Never point `DATABASE_URL_TEST` at `cats_db`. The test environment guard (`backend/src/config/env.js`) aborts if tests are not configured strictly against `cats_test`.
- When changing `backend/prisma/schema.prisma`, generate a proper Prisma migration instead of editing existing applied migrations or using destructive resets against shared databases.

## Verification Checklist Before Opening a PR

Run all checks from your local clone:

```bash
# 1. Backend & integration tests (runs exclusively against cats_test)
cd backend
npm test

# 2. Frontend JavaScript syntax check (bash/zsh) or run node --check on each file
for f in ../frontend/assets/js/*.js; do node --check "$f"; done

# 3. Frontend CSP & asset reference verification
cd ../frontend-setup
npm run verify -- ../frontend
```

On Windows PowerShell:

```powershell
cd backend
npm test
Get-ChildItem ..\frontend\assets\js\*.js | ForEach-Object { node --check $_.FullName }
cd ..\frontend-setup
npm run verify -- ..\frontend
```

Make sure no `.env` files, database dumps, private keys, or real credentials appear in `git status` or `git diff`.

## Reporting Bugs or Suggesting Changes

- Open a GitHub issue with steps to reproduce, expected vs. actual behavior, relevant role (`ADMIN` or `TEACHER`), and non-sensitive log snippets.
- For security issues, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
