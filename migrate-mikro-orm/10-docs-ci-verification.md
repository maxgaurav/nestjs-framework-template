# 10 — AGENTS.md, CI and final verification

**Status: not started.**

Goal: the docs describe the new way of working, CI enforces it, and the app behaves as it did at the
baseline.

## AGENTS.md

Rewrite these sections. Keep the rest.

- [ ] **Stack**: MikroORM 7 (PostgreSQL, Unit of Work, request/transaction context) replaces
      Sequelize + cls-hooked.
- [ ] **TypeScript strictness**: replace the Sequelize `declare` rule with the entity rules:
      - `!` / `?` / `| null`;
      - explicit `type`;
      - `Ref<>` / `Rel<>` for relations;
      - `hidden: true` for secrets;
      - `persist: false` / `@Formula` for values that must not be saved.
- [ ] **Models → Entities**: location, `*Entity` naming, explicit registration in
      `default-connection-entities.ts`, snake_case scalars, relations instead of `*_id` scalars.
- [ ] **Repositories**: `BaseRepository<T>`, plain injectables, may own several related entities,
      registered **and exported** in `RepositoriesModule`. No `transaction` parameters. Scopes as
      `FilterQuery` functions, populate presets, `whereExists`.
- [ ] **Unit of Work rules**:
      - change entities, never "save" them;
      - the transaction scope flushes;
      - explicit `flush()` only for an early id or to catch a constraint error locally;
      - everything dirty is persisted;
      - bulk native operations skip subscribers.
- [ ] **Transactions**:
      - `@UseInterceptors(TransactionInterceptor)` for HTTP mutations;
      - `createManaged` outside HTTP;
      - nested scopes are savepoints;
      - `@ReqTransaction()` is gone;
      - non-HTTP entry points need a request context.
- [ ] **Events**:
      - record-change events come from repositories (bulk writes) or lifecycle subscribers using
        change sets;
      - always queued with `registerEventCallBacks(callback)`, which runs after the current managed
        scope commits, or immediately outside one.
- [ ] **API data access / pagination**: `paginate()`, response shape unchanged.
- [ ] **Migrations & CLI**:
      - the migration pattern is unchanged (umzug, `export default { up, down }` with
        `QueryInterface`, `SequelizeMeta`);
      - **`sequelize` may only be imported by migrations and the migrator**;
      - every entity change needs a migration, and `migration:check` enforces it;
      - `database:create` now works on a fresh checkout.
- [ ] **Test setup**:
      - `managedTransaction` now shares the request context;
      - factories create through repositories / `em.create`;
      - no `transaction` arguments.

## CI

- [ ] Add `npm run app:command -- migration:check` after `migration:run` in the e2e job.
- [ ] Add the phase 09 grep check: only the migrator and migrations may import `sequelize` / `umzug`.
- [ ] Keep build, typecheck, lint, unit and e2e as they are.

## Final verification

- [ ] `route:list` matches `baseline-routes.txt`.
- [ ] `GET /api-documentation/v1-json` matches `baseline-openapi.json` (no contract changes).
- [ ] Schema after `migration:run` matches `baseline-schema.sql`, apart from the migrations table.
- [ ] All unit and e2e tests pass. The test counts differ from the baseline only by the deletions
      listed in phase 05.
- [ ] Boot `dist/main.js` normally and in cluster mode. Smoke-test the password, authorization-code,
      PKCE and refresh flows. `GET /health` is `up`.
- [ ] Run every database CLI command from `dist/cli.js`. `npm run tinker` can query through a
      repository.
- [ ] Compare build, typecheck, lint, test and e2e wall times with the baseline. Record them.
- [ ] Update the README phase table and write the Outcome sections.

## Outcome

_Not run yet._
