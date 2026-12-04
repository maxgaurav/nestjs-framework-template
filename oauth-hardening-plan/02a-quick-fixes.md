# 02a — Quick fixes: hashed client secrets, no-store, rate limits

**Status: done.** Runs **before** the MikroORM migration (README, order).

Goal: client secrets are hashed, token responses are never cached, and sign-in endpoints are rate
limited. Small changes with one small migration, so the MikroORM migration has little extra to
port. Refresh-token families and per-client lifetimes are phase 02b, after MikroORM.

## Tasks

- [x] **Client secrets hashed:**
  - [x] migration: hash every existing `oauth_clients.secret` in place (SHA-512, hex). `down` cannot
        restore them: it leaves the hashes and says so in a comment;
  - [x] `ClientRepository` (renamed in phase 01) hashes on create and compares with
        `crypto.timingSafeEqual`; `findForIdAndSecret` no longer puts the secret in the SQL `WHERE`;
  - [x] the CLI prints the plain secret once, on creation;
  - [x] `oauth:client:update --rotate-secret` issues and prints a new one.
- [x] **`Cache-Control: no-store`** and `Pragma: no-cache` on every `/oauth/token` response,
      errors included.
- [x] **Rate limits** with `@nestjs/throttler` (in-memory storage, per process; note cluster mode in
      AGENTS.md):
  - [x] `POST /oauth/token`: per IP and per `client_id`;
  - [x] `POST /oauth/authorization/login` and `POST /oauth/authorization/password`: per IP and per
        submitted email;
  - [x] limits in a config loader (`src/environment/configs/`), with defaults; 429 on excess.
- [x] **AGENTS.md:** short notes on hashed client secrets and the rate limits.

## Tests (e2e)

- [x] A hashed secret authenticates; a wrong secret is refused; the database never holds the plain
      secret.
- [x] A client created before the migration still authenticates with its original secret.
- [x] `/oauth/token` responses (success and error) carry `Cache-Control: no-store`.
- [x] Rate limit: the N+1th token request in the window gets 429; same for login.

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

Run 2026-12-04 on `feature/oauth-hardening`, committed as one commit after phase 01.

**What changed**

- Migration `20261204011503-HashOauthClientSecrets`: widens `secret` to 128 characters and hashes
  plain secrets in place (`HASH_SECRETS_SQL`, Postgres `sha512`). It skips NULL, empty and
  already-hashed values (128 hex characters; generated secrets are 80), so `up` after a rollback
  never hashes a hash. `down` is a no-op that says why.
- `ClientRepository`: `hashClientSecret` (SHA-512 hex); `create` stores the hash and returns
  `{ client, secret }` (the plain secret, or `null` for a public client); `rotateSecret`;
  `findForIdAndSecret` loads the active client by id and compares hashes with
  `crypto.timingSafeEqual`. A public client never matches.
- CLI: `oauth:generate-client` prints the plain secret once. `oauth:client:update --rotate-secret`
  prints a new one and refuses public clients.
- `NoStoreMiddleware` on `/oauth/token` (`Cache-Control: no-store`, `Pragma: no-cache`), mounted
  in `AuthModule`, so errors written by exception filters carry it too.
- `@nestjs/throttler` 6.8: four named throttlers in `src/auth/rate-limits/sign-in-throttlers.ts`
  (token per IP and per `client_id`; login per IP and per email, lower-cased). `ThrottlerGuard`
  runs first on `POST /oauth/token`, `POST /oauth/authorization/password` and
  `POST /oauth/authorization/login`; each route skips the other pair (`TOKEN_ONLY` /
  `LOGIN_ONLY`). With no `client_id` or email, the tracker falls back to the IP. Limits come from
  `rateLimitConfig` (`RATE_LIMIT_*` as `<requests>/<seconds>`; defaults: token 60/60 s per IP and
  300/60 s per client, login 20/60 s per IP and 10/600 s per email), documented in `.env.example`.
- AGENTS.md: hashed secrets, registered redirect URIs, rate limits (in memory, so per worker in
  cluster mode), no-store. README: the secret is shown once, `--rotate-secret`.

**Differences from the plan**

- Phase 01's migration now sizes `secret` at 128 characters in both `up` and `down`. Otherwise
  rolling back both migrations and running them again failed: the hashes no longer fit in
  `varchar(100)`.
- `clientFactory` returns `TestClient` (`ClientModel & { plainSecret }`), and tests authenticate
  with `plainSecret`. The database holds only the hash.
- The controller unit specs swap `ThrottlerGuard` for a guard that lets everything through; the
  limits are tested end to end.
- `req.ip` is the socket address: behind a proxy, the app needs Express `trust proxy` for per-IP
  limits to see the client's address. Not changed here.

**Tests**

- e2e: only the hash is stored; a plain secret hashed by the migration's SQL (run twice)
  authenticates and was refused before; `no-store` / `no-cache` on a success, a wrong secret and a
  validation error; per-client, per-email (case-insensitive), token-per-IP and login-per-IP limits
  answer 429 on the N+1th request, with token and login counted separately (own app instances,
  low limits; `test/e2e-env.ts` sets the limits high for every other suite); `--rotate-secret`
  (new secret works, old one stops); public clients cannot rotate.
- Unit: the repository spec now covers hashing and constant-time matching (it expected the old
  plain-secret contract).
- `npm run build`, `typecheck`, `lint`: pass. `npm test`: 300 passed. `npm run test:e2e`: 93 passed.
- `migration:rollback --till 2` → `migration:run` and `--till 1` → `run`, with a hashed client
  present: both work and the hash is unchanged.
