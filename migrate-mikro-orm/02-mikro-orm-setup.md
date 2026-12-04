# 02 — MikroORM setup next to Sequelize

**Status: not started.**

Goal: MikroORM is configured, connected and health-checked, while Sequelize keeps serving the app.
Nothing reads or writes through MikroORM yet.

## Tasks

- [ ] **Check the OAuth stage is done:** `oauth-hardening-plan/` phases 01, 02a, 10 and 03 are on
      `master` (README "Order with the OAuth hardening plan"). Do not start otherwise.
- [ ] **Rebase** `feature/migrate-mikro-orm` onto `master`.
- [ ] **Refresh the baseline** (phase 01 ran before the OAuth stage): re-run the checks in
      `baseline.md` and regenerate `baseline-routes.txt`, `baseline-openapi.json` and
      `baseline-schema.sql` (phase 03's parity check compares against it). Record the new commit and
      results in `baseline.md`, keeping the old results below for reference, and update the README
      inventory table.
- [ ] **Install** `@mikro-orm/core`, `@mikro-orm/postgresql`, `@mikro-orm/decorators` (`^7.2`)
      and `@mikro-orm/nestjs` (`^7.1`). No `@mikro-orm/migrations`: umzug stays (decision 9). Approve any install scripts
      in `allowScripts`. Run `npm ls pg` and dedupe to one copy (README risk table).
- [ ] **Config types** (`src/environment/environment-types.interface.ts`):
      `DatabaseConnectionConfig` stops extending `SequelizeModuleOptions` and becomes our own
      interface:
      - host, port, user, password, dbName;
      - pool `min` / `max`, timezone, `debug`;
      - `replicas`;
      - the existing `migrationDirectory` / `migrationSourceDirectory` (unchanged; the umzug migrator
        reads them).
      The standalone migrator in phase 08 builds its Sequelize options from these same fields. While
      the app still runs on Sequelize, keep its extra fields in a separate `legacySequelize` key that
      phase 09 deletes.
- [ ] **Config loader** (`src/environment/configs/databases.ts`): same env variable names. Use
      `satisfies DatabaseConnectionConfig`. Map `DB_USE_READ_WRITE_CLUSTER` and the `DB_READ_*`
      variables to MikroORM `replicas` (`preferReadReplicas` for reads outside a transaction).
      **Fix:** the replica default port 3306 becomes 5432.
- [ ] **`DatabaseConfigService`** implements `MikroOrmOptionsFactory`:
  - [ ] `driver: PostgreSqlDriver`, entities from the explicit list
        `src/databases/entities/default-connection-entities.ts` (empty for now; phase 03 fills it);
  - [ ] `allowGlobalContext: false`, `registerRequestContext: false` (decisions 3 and 4);
  - [ ] `debug` + `logger` routed to `LoggingService.debug(…, 'DatabaseModule')`, with query
        parameters, when `DB_DEBUG=true`;
  - [ ] `forceUtcTimezone` / timezone matching today's `+00:00`;
  - [ ] no MikroORM `migrations` options: migrations stay on umzug (decision 9).
- [ ] **`DatabasesModule`** imports `MikroOrmModule.forRootAsync({ useClass: DatabaseConfigService })`
      next to `SequelizeModule`. It exports `MikroOrmModule`.
- [ ] **Request context middleware** `src/databases/middlewares/request-context/request-context.middleware.ts`:
      reuse `RequestContext.currentRequestContext()` if one exists, otherwise
      `RequestContext.create(orm.em, next)`. Apply it to all routes (`'{*splat}'`) in
      `DatabasesModule.configure`. The e2e harness puts requests in a `TransactionContext`, which
      takes precedence (spike S1), so this middleware stays test-agnostic. Port it from
      `spike/mikro-orm`, together with `MikroOrmConfigService` (`ReflectMetadataProvider`,
      `driver: PostgreSqlDriver` on `forRootAsync`).
- [ ] **Health**: add `MikroOrmHealthIndicator.pingCheck('database-default')` next to the Sequelize
      check. Phase 09 removes the Sequelize one. Keep the `GET /health` response shape.
- [ ] **Entry points**: nothing to register for MikroORM (no global CLS binding). Leave
      `registerSequelizeCls()` until phase 09.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- The app boots. `GET /health` shows the database `up`. Boot `dist/main.js` in cluster mode too.
- `npm test` and `npm run test:e2e` give the same results as the baseline.
- The pool holds two connection sets for now (Sequelize + MikroORM). Note it in the Outcome. It ends
  in phase 09.

## Outcome

_Not run yet._
