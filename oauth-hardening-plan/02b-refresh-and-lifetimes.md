# 02b — Per-client token lifetimes and refresh-token reuse detection

**Status: not started.** Runs **after** the MikroORM migration (README, order): the rotation logic
depends on how transactions and locking work, so it is written once, on MikroORM.

Goal: token lifetimes are set per client (default 30 days, `NULL` = never expires), and reusing a
rotated refresh token is detected.

By the time this phase runs, the access and refresh token repositories are already
`src/repositories/access-token/` and `src/repositories/refresh-token/` (MikroORM phase 05), the ORM
is MikroORM (entities, Unit of Work), and `@ReqTransaction()` no longer exists. Migrations keep
the umzug `QueryInterface` format (MikroORM decision 9); every new column also goes on its entity.
Follow AGENTS.md as it stands then.

## Tasks

- [ ] **Per-client lifetimes:**
  - [ ] migration: `oauth_clients.access_ttl integer NULL DEFAULT 2592000` and
        `refresh_ttl integer NULL DEFAULT 2592000` (seconds, 30 days); entity properties;
  - [ ] the token endpoint computes `expires_at` from the client's values (`NULL` → `NULL`, never
        expires), for issue and for refresh;
  - [ ] remove `expirationTimeAccessToken` / `expirationTimeRefreshToken` from `JwtConfig` and
        `src/environment/configs/jwt.ts`, and the controller helpers that read them;
  - [ ] CLI: `--access-ttl <seconds|none>` and `--refresh-ttl <seconds|none>` on
        `oauth:generate-client` and `oauth:client:update`;
  - [ ] **production warning:** on `onApplicationBootstrap` when `NODE_ENV=production`, log a
        warning naming every active client with a `NULL` lifetime (do not block boot).
- [ ] **Refresh token families and reuse detection:**
  - [ ] migration: `family_id uuid` on access and refresh tokens (backfill: each existing pair is
        its own family), `oauth_refresh_tokens.rotated_at timestamptz NULL`,
        `successor_id varchar NULL`;
  - [ ] rotation marks the old refresh token `rotated_at` + `successor_id` and revokes its access
        token, instead of deleting the old access token row;
  - [ ] presenting a rotated refresh token **within 30 seconds** returns the successor pair again
        (re-sign the successor ids; the bearer JWT only holds the row id);
  - [ ] **after 30 seconds**, revoke every access and refresh token of the family, log a warning,
        and answer as an invalid refresh token;
  - [ ] the rotation runs in the request transaction and takes a pessimistic write lock on the
        refresh token row (MikroORM `LockMode.PESSIMISTIC_WRITE`), so two parallel refreshes cannot
        both rotate.
- [ ] **AGENTS.md:** short notes on per-client lifetimes and refresh families.

## Tests (e2e)

- [ ] Default client: tokens expire in 30 days. `NULL` lifetimes: `expires_at` is `null` and the
      token works. A short lifetime: the token is refused after it passes.
- [ ] Refresh within the grace window returns the same successor pair; after it, the whole family
      is revoked (the successor access token stops working too).
- [ ] Two parallel refreshes with the same token both succeed with the same pair.
- [ ] Unit test: the production warning lists only clients with a `NULL` lifetime.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.
- Migrations run, roll back and run again; `migration:check` (MikroORM plan) reports no drift.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/02b-refresh-and-lifetimes.md, and
follow AGENTS.md. Phases 01, 02a, 10 and 03 and the whole MikroORM migration are done. Implement
phase 02b as written on MikroORM: per-client token lifetimes (seconds, default 30 days, NULL = never
expires, production boot warning, CLI options, the hard-coded jwt.ts lifetimes removed) and
refresh-token families with reuse detection, the 30-second grace window and a pessimistic row lock
against parallel rotation. Write the refresh-reuse e2e test first and confirm it fails before the
change. Add every listed test. Keep the token response shape unchanged. Run build, typecheck, lint,
unit and e2e tests, the migration run/rollback/run check and migration:check. Tick the checkboxes,
write the Outcome section, and stop without committing. If a task turns out wrong or impossible,
stop and explain instead of improvising.
```

## Outcome

_Not run yet._
