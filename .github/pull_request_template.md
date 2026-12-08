## Summary
<!-- Briefly describe what this PR changes and why. -->

## Related Issue
<!-- Closes #... -->

## Scope & Safety Checklist
- [ ] Preserves approved stack (Vanilla ES modules, Express, Prisma, MySQL 8 InnoDB)
- [ ] No `.env`, credentials, private keys, or database dumps included
- [ ] No destructive migration or modification to `cats_db`
- [ ] Frontend complies with strict CSP (`script-src 'self'`, zero inline scripts/styles, zero web storage)

## Verification Run Locally
- [ ] `cd backend && npm test` passed against `cats_test`
- [ ] `node --check` passed on all `frontend/assets/js/*.js` files
- [ ] `cd frontend-setup && npm run verify -- ../frontend` passed
- [ ] Manual browser check completed (specify role & viewport):
