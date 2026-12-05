# 02b — Per-client token lifetimes and refresh-token reuse detection

**Status: done** (see Outcome). Runs **after** the MikroORM migration (README, order): the rotation logic
depends on how transactions and locking work, so it is written once, on MikroORM.

Goal: token lifetimes are set per client (default 30 days, `NULL` = never expires), and reusing a
rotated refresh token is detected.

By the time this phase runs, the access and refresh token repositories are already
`src/repositories/access-token/` and `src/repositories/refresh-token/` (MikroORM phase 05), the ORM
is MikroORM (entities, Unit of Work), and `@ReqTransaction()` no longer exists. Migrations keep
the umzug `QueryInterface` format (MikroORM decision 9); every new column also goes on its entity.
Follow AGENTS.md as it stands then.

## Tasks

- [x] **Per-client lifetimes:**
  - [x] migration: `oauth_clients.access_ttl integer NULL DEFAULT 2592000` and
        `refresh_ttl integer NULL DEFAULT 2592000` (seconds, 30 days); entity properties;
  - [x] the token endpoint computes `expires_at` from the client's values (`NULL` → `NULL`, never
        expires), for issue and for refresh;
  - [x] remove `expirationTimeAccessToken` / `expirationTimeRefreshToken` from `JwtConfig` and
        `src/environment/configs/jwt.ts`, and the controller helpers that read them;
  - [x] CLI: `--access-ttl <seconds|none>` and `--refresh-ttl <seconds|none>` on
        `oauth:generate-client` and `oauth:client:update`;
  - [x] **production warning:** on `onApplicationBootstrap` when `NODE_ENV=production`, log a
        warning naming every active client with a `NULL` lifetime (do not block boot).
- [x] **Refresh token families and reuse detection:**
  - [x] migration: `family_id uuid` on access and refresh tokens (backfill: each existing pair is
        its own family), `oauth_refresh_tokens.rotated_at timestamptz NULL`,
        `successor_id varchar NULL`;
  - [x] rotation marks the old refresh token `rotated_at` + `successor_id` and revokes its access
        token, instead of deleting the old access token row;
  - [x] presenting a rotated refresh token **within 30 seconds** returns the successor pair again
        (re-sign the successor ids; the bearer JWT only holds the row id);
  - [x] **after 30 seconds**, revoke every access and refresh token of the family, log a warning,
        and answer as an invalid refresh token;
  - [x] the rotation runs in the request transaction and takes a pessimistic write lock on the
        refresh token row (MikroORM `LockMode.PESSIMISTIC_WRITE`), so two parallel refreshes cannot
        both rotate.
- [x] **AGENTS.md:** short notes on per-client lifetimes and refresh families.

## Tests (e2e)

- [x] Default client: tokens expire in 30 days. `NULL` lifetimes: `expires_at` is `null` and the
      token works. A short lifetime: the token is refused after it passes.
- [x] Refresh within the grace window returns the same successor pair; after it, the whole family
      is revoked (the successor access token stops working too).
- [x] Two parallel refreshes with the same token both succeed with the same pair.
- [x] Unit test: the production warning lists only clients with a `NULL` lifetime.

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

Done on MikroORM, with migrations on MikroORM's migrator and Kysely's builder (MikroORM phase 11
replaced the umzug format this plan assumed).

- **Migration** `20261205151243-token-lifetimes-and-families.ts` (made with `migration:make`):
  - `oauth_clients.access_ttl` / `refresh_ttl` `integer NULL DEFAULT 2592000`.
  - `oauth_access_tokens.family_id uuid NOT NULL` (backfilled with `uuid_generate_v4()`: each
    existing pair is its own family), index `oauth_access_tokens_family_id`. Also
    `oauth_access_tokens.revoked_at timestamptz NULL`.
  - `oauth_refresh_tokens.rotated_at timestamptz NULL` and `successor_id varchar(100) NULL`, a
    self-referencing foreign key (`ON DELETE SET NULL`) with an index.
  - Exact `down()`. It runs, rolls back and runs again (CLI e2e on a scratch database), and
    `migration:check` is clean.
- **Deviation:** `family_id` is on **access tokens only**, not on refresh tokens too. A refresh
  token always belongs to one access token, so a second copy of the family could only drift.
  "Revoke every access and refresh token of the family" is one `UPDATE … SET revoked_at` on the
  access tokens; a refresh token is refused once its access token is revoked. For that, access
  tokens gained `revoked_at`: the plan's "revokes its access token" needed a column, since rows are
  no longer deleted.
- **Lifetimes:** `TokenIssuerService` (`src/auth/services/token-issuer/`) computes `expires_at`
  from the client for issue and refresh, via `expiresAfter` (`src/auth/helpers/token-lifetime/`).
  The response's `expires_at` is the access token's expiry; the response shape is unchanged.
  `JwtConfig`, `src/environment/configs/jwt.ts` and the controller helpers are gone. The old
  default was 30 days for access and 60 for refresh tokens; a client now defaults to 30 for both.
- **CLI:** `--access-ttl` / `--refresh-ttl <seconds|none>` on `oauth:generate-client` and
  `oauth:client:update` (a lifetime alone is a valid update), and both commands print the
  lifetimes. The option parsers validate and return the string: nest-commander turns a parser's
  `null` into `""`, which the database refused.
- **Production warning:** `TokenLifetimeWarningService` (`onApplicationBootstrap`, only when
  `SystemConfig.production`, i.e. `NODE_ENV=production`) logs a warning naming active clients with
  a `NULL` lifetime; boot continues. Checked by booting `dist/main.js` in production with such a
  client.
- **Families and reuse:** `RefreshTokenGrantType` (a guard, outside the request transaction)
  refuses an unexchangeable token (`isExchangeable`: not rotated, unexpired, access token not
  revoked). For a rotated token it lets a retry within 30 s through, and after that revokes the
  family with a native write, which stays even though the request fails, logs a warning and
  answers invalid. `TokenIssuerService.refresh` then locks the row
  (`RefreshTokenRepository.lockForRotation`: `LockMode.PESSIMISTIC_WRITE`, `refresh: true`) and
  either rotates the token or returns the successor pair while that pair is unused. The token is
  locked without a populate (PostgreSQL refuses `FOR UPDATE` on the nullable side of an outer
  join), then its relations are loaded.
- **Tests:**
  - e2e lifetimes: a default client gets 30 days; `NULL` lifetimes give `expires_at: null` and a
    working token; a 1-second lifetime is refused once passed. That test fakes only `Date`
    (`vi.useFakeTimers({ toFake: ['Date'] })`): a real 1.1 s wait failed once in about six runs on
    WSL2, where wall-clock corrections race the monotonic `setTimeout`.
  - e2e refresh: rotation (the old access token stops working), a reuse within the grace window
    returns the same pair, reuse after it revokes the family (the successor pair stops working),
    and two parallel refreshes get the same pair. The parallel test commits for real, outside the
    test transaction, so the row lock is exercised, and deletes its client and user afterwards.
    The lifetime regression test now uses distinct client lifetimes (1 and 2 days).
  - e2e CLI: default and custom lifetimes, an update to lifetimes alone, and the
    `findActiveWithoutExpiry` query behind the warning (active clients only).
  - Unit: lifetime parsing and expiry, the grace window, `isExchangeable`, and the warning service
    (names each client and which tokens never expire, quiet otherwise, no query outside
    production).
  - `oauth.controller.spec.ts` was removed: it tested the removed config lifetimes and mocked
    wiring of what is now a thin controller (AGENTS.md: no unit tests for trivial controllers).
    The e2e suite covers the endpoint.
- **New-project simplifications:** no app-wide lifetime setting or env variable, so a client
  carries its own lifetimes. Rows from before families are simply backfilled as one family each.
- Checks: build, typecheck, lint, unit (352), e2e (121), migrations run, roll back and run again,
  `migration:check` clean on the dev database, and `dist/main.js` boots with `/health` up.
