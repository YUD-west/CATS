# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in CATS, **please do not open a public GitHub issue**.

Instead, report it privately through **GitHub Security Advisories** ("Report a vulnerability" in the repository's **Security** tab) or contact the project maintainer directly via the email configured on the repository owner's profile.

Please include:
- A clear description of the issue and affected files or endpoints
- Steps to reproduce or proof-of-concept request details
- The role context required (`Unauthenticated`, `TEACHER`, or `ADMIN`)
- Any suggested remediation if you have one

We aim to acknowledge reports promptly, investigate before public disclosure, and coordinate fixes with the reporter.

## Implemented Security Controls

CATS includes the following baseline security mechanisms in `backend/src/`:

- **Session Authentication**: JWT tokens stored strictly in `HttpOnly`, `SameSite=Lax` cookies (`Secure` enabled automatically when `NODE_ENV=production`), paired with server-side `sessions` rows checked on every request.
- **Immediate Session Revocation**: Password changes revoke all other active sessions while preserving the current session; account deactivation, role changes, `logout`, and `logout-all` revoke active sessions immediately.
- **No Public Self-Registration**: Initial administrator creation requires the CLI bootstrap script (`npm run bootstrap:admin`) guarded by a MySQL advisory lock (`GET_LOCK`). Additional users are provisioned only by an authenticated `ADMIN`, and creating another `ADMIN` requires `confirmAdminCreation` plus current administrator password re-verification.
- **CSRF & Origin Protection**: CORS allowlist (`CORS_ORIGIN`) plus `csrfOriginGuard` validating `Origin`/`Referer` headers and requiring JSON content type or `X-Requested-With: fetch` on state-changing browser requests.
- **HTTP Headers & CSP**: Helmet with `default-src 'self'`, `script-src 'self'`, `img-src 'self' data:`, and `express.static` blocked from serving `.md` files or dotfiles.
- **Rate Limiting & Validation**: Configurable login rate limiting (`express-rate-limit`), strict `TRUST_PROXY` parsing (defaulting to `false`), Zod schema validation, and Prisma parameterized queries / InnoDB `CHECK` constraints.

## Secret Handling Rules for Contributors

- Never commit `.env`, `.env.*` (other than `.env.example`), TLS private keys, database backups, or seeded production credentials.
- Always generate a high-entropy `JWT_SECRET` (minimum 32 characters, without `CHANGE_ME`) per environment.
- Rotate database credentials and `JWT_SECRET` immediately if a `.env` file is ever exposed.
