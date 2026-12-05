# 10 — AGENTS.md, CI and final verification

**Status: done.**

Goal: the docs describe the new way of working, CI enforces it, and the app behaves as it did at the
baseline.

## AGENTS.md

Rewrite these sections. Keep the rest.

- [x] **Stack**: MikroORM 7 (PostgreSQL, Unit of Work, request/transaction context) replaces
      Sequelize + cls-hooked.
- [x] **TypeScript strictness**: replace the Sequelize `declare` rule with the entity rules:
      - `!` / `?` / `| null`;
      - explicit `type`;
      - `Ref<>` / `Rel<>` for relations;
      - `hidden: true` for secrets;
      - `persist: false` / `@Formula` for values that must not be saved.
- [x] **Models → Entities**: location, `*Entity` naming, explicit registration in
      `default-connection-entities.ts`, snake_case scalars, relations instead of `*_id` scalars.
- [x] **Repositories**: `BaseRepository<T>`, plain injectables, may own several related entities,
      registered **and exported** in `RepositoriesModule`. No `transaction` parameters. Scopes as
      `FilterQuery` functions, populate presets, `whereExists`.
- [x] **Unit of Work rules**:
      - change entities, never "save" them;
      - the transaction scope flushes;
      - explicit `flush()` only for an early id or to catch a constraint error locally;
      - everything dirty is persisted;
      - bulk native operations skip subscribers.
- [x] **Transactions**:
      - `@UseInterceptors(TransactionInterceptor)` for HTTP mutations;
      - `createManaged` outside HTTP;
      - nested scopes are savepoints;
      - `@ReqTransaction()` is gone;
      - non-HTTP entry points need a request context.
- [x] **Events**:
      - record-change events come from repositories (bulk writes) or lifecycle subscribers using
        change sets;
      - always queued with `registerEventCallBacks(callback)`, which runs after the current managed
        scope commits, or immediately outside one.
- [x] **API data access / pagination**: `paginate()`, response shape unchanged.
- [x] **Migrations & CLI**:
      - the migration pattern is unchanged (umzug, `export default { up, down }` with
        `QueryInterface`, `SequelizeMeta`);
      - **`sequelize` may only be imported by migrations and the migrator**;
      - every entity change needs a migration, and `migration:check` enforces it;
      - `database:create` now works on a fresh checkout.
- [x] **Test setup**:
      - `managedTransaction` now shares the request context;
      - factories create through repositories / `em.create`;
      - no `transaction` arguments.

## CI

- [x] Add `npm run app:command -- migration:check` after `migration:run` in the e2e job.
- [x] Add the phase 09 grep check: only the migrator and migrations may import `sequelize` / `umzug`.
- [x] Keep build, typecheck, lint, unit and e2e as they are.

## Final verification

- [x] `route:list` matches `baseline-routes.txt`.
- [x] `GET /api-documentation/v1-json` matches `baseline-openapi.json` (no contract changes).
- [x] Schema after `migration:run` matches `baseline-schema.sql`, apart from the migrations table.
- [x] All unit and e2e tests pass. The test counts differ from the baseline only by the deletions
      listed in phase 05.
- [x] Boot `dist/main.js` normally and in cluster mode. Smoke-test the password, authorization-code,
      PKCE and refresh flows. `GET /health` is `up`.
- [x] Run every database CLI command from `dist/cli.js`. `npm run tinker` can query through a
      repository.
- [x] Compare build, typecheck, lint, test and e2e wall times with the baseline. Record them.
- [x] Update the README phase table and write the Outcome sections.

## Outcome

Done (2026-12-05).

**AGENTS.md** rewritten for MikroORM: Stack; TypeScript strictness (entity property rules replace
the `declare` rule); Transactions (context EntityManager, Unit of Work, no global context); API data
access (`paginate`, `populate`, `$some` / `$none`, `whereExists`, named filters); **Models →
Entities**; Repositories (`BaseRepository<T>`, no flushing); Migrations & CLI; Test setup. The
Events section was rewritten in phase 07 and the CLI section in phase 08.

**CI and lint:**
- the e2e job runs `migration:check` after `migration:run`;
- the Sequelize boundary is an oxlint rule (`no-restricted-imports` on `sequelize` / `umzug`, off
  for the migrations, the migrator, `make-migration` and the schema-parity spec), so it fails in
  the editor and in `npm run lint`, not only in CI. Checked with a probe file importing `Op`;
- the stale `paginate-overwrite` ignore pattern is gone.

**Final verification:**

| Check | Result |
| ----- | ------ |
| `route:list` | ✅ the 9 routes of `baseline-routes.txt`. It also prints `ACL /oauth/token`: `NoStoreMiddleware` is registered for every method, which Express records as a route. Pre-existing (OAuth phase 03, before the baseline), not from this migration |
| OpenAPI (`/api-documentation/v1-json`) | ✅ identical to `baseline-openapi.json` |
| Schema after `migration:run` | ✅ identical to `baseline-schema.sql` (phases 08 and 09) |
| Unit / e2e | ✅ 75 files, 338 tests / 15 files, 113 tests. Differences from the baseline (341 / 96) come from the specs deleted in phases 05, 08 and 09 and the probes added in 04, 06, 07 and 08 |
| `dist/main.js` | ✅ `/health` up; cluster mode (2 workers) boots, answers `/health`, and the workers exit with the primary; one database connection per process after boot |
| Token flows on `dist/main.js` (scratch database) | ✅ password grant, then `refresh_token` grant; reusing the rotated refresh token is refused (422). Authorization code and PKCE go through the login form and are covered over HTTP by `test/auth/authorization-code-flow.e2e-spec.ts` |
| Database CLI from `dist/cli.js` | ✅ every command (phase 08), again after phase 09 |
| `npm run tinker` | ✅ `get(UserRepository).findByEmail(...)` and writes with `em.flush()` |

**Timings** (baseline → now): build 0.4 → 0.6 s, typecheck 0.5 → 0.6 s, lint 1.8 → 2.3 s, unit
5.2 → 6.2 s, e2e 12.7 → 32.5 s. Of the e2e time, 12 s is the new database-commands spec (15 CLI
processes on a scratch database); the rest is three more spec files booting the app and MikroORM
metadata discovery per file. If e2e time starts to matter, that spec is the one to move to a
separate CI step.

Note for the smoke tests: `POST /oauth/token` answers 404 without `Accept: application/json` (a
deliberate check in `TokenRequestService`).
