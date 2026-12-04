# 02a — Quick fixes: hashed client secrets, no-store, rate limits

**Status: not started.** Runs **before** the MikroORM migration (README, order).

Goal: client secrets are hashed, token responses are never cached, and sign-in endpoints are rate
limited. Small changes with one small migration, so the MikroORM migration has little extra to
port. Refresh-token families and per-client lifetimes are phase 02b, after MikroORM.

## Tasks

- [ ] **Client secrets hashed:**
  - [ ] migration: hash every existing `oauth_clients.secret` in place (SHA-512, hex). `down` cannot
        restore them: it leaves the hashes and says so in a comment;
  - [ ] `ClientRepository` (renamed in phase 01) hashes on create and compares with
        `crypto.timingSafeEqual`; `findForIdAndSecret` no longer puts the secret in the SQL `WHERE`;
  - [ ] the CLI prints the plain secret once, on creation;
  - [ ] `oauth:client:update --rotate-secret` issues and prints a new one.
- [ ] **`Cache-Control: no-store`** and `Pragma: no-cache` on every `/oauth/token` response,
      errors included.
- [ ] **Rate limits** with `@nestjs/throttler` (in-memory storage, per process; note cluster mode in
      AGENTS.md):
  - [ ] `POST /oauth/token`: per IP and per `client_id`;
  - [ ] `POST /oauth/authorization/login` and `POST /oauth/authorization/password`: per IP and per
        submitted email;
  - [ ] limits in a config loader (`src/environment/configs/`), with defaults; 429 on excess.
- [ ] **AGENTS.md:** short notes on hashed client secrets and the rate limits.

## Tests (e2e)

- [ ] A hashed secret authenticates; a wrong secret is refused; the database never holds the plain
      secret.
- [ ] A client created before the migration still authenticates with its original secret.
- [ ] `/oauth/token` responses (success and error) carry `Cache-Control: no-store`.
- [ ] Rate limit: the N+1th token request in the window gets 429; same for login.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.
- Migrations run, roll back and run again.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/02a-quick-fixes.md, and follow
AGENTS.md. Phase 01 is done. Implement phase 02a as written: hashed client secrets (SHA-512,
constant-time compare, in-place migration, secret shown once, --rotate-secret),
Cache-Control: no-store on /oauth/token, and rate limits with @nestjs/throttler. Do not touch
refresh tokens or token lifetimes (that is phase 02b, after the MikroORM migration). Add every
listed test. Keep the token response shape unchanged. Run build, typecheck, lint, unit and e2e
tests and the migration run/rollback/run check. Tick the checkboxes, write the Outcome section, and
stop without committing. If a task turns out wrong or impossible, stop and explain instead of
improvising.
```

## Outcome

_Not run yet._
