# 02 — MikroORM setup next to Sequelize

**Status: done.**

Goal: MikroORM is configured, connected and health-checked, while Sequelize keeps serving the app.
Nothing reads or writes through MikroORM yet.

## Tasks

- [x] **Check the OAuth stage is done:** `oauth-hardening-plan/` phases 01, 02a, 10 and 03 are on
      `master` (README "Order with the OAuth hardening plan"). Do not start otherwise.
- [x] **Rebase** `feature/migrate-mikro-orm` onto `master`.
- [x] **Refresh the baseline** (phase 01 ran before the OAuth stage): re-run the checks in
      `baseline.md` and regenerate `baseline-routes.txt`, `baseline-openapi.json` and
      `baseline-schema.sql` (phase 03's parity check compares against it). Record the new commit and
      results in `baseline.md`, keeping the old results below for reference, and update the README
      inventory table.
- [x] **Install** `@mikro-orm/core`, `@mikro-orm/postgresql`, `@mikro-orm/decorators` (`^7.2`)
      and `@mikro-orm/nestjs` (`^7.1`). No `@mikro-orm/migrations`: umzug stays (decision 9). Approve any install scripts
      in `allowScripts`. Run `npm ls pg` and dedupe to one copy (README risk table).
- [x] **Config types** (`src/environment/environment-types.interface.ts`):
      `DatabaseConnectionConfig` stops extending `SequelizeModuleOptions` and becomes our own
      interface: - host, port, user, password, dbName; - pool `min` / `max`, timezone, `debug`; - `replicas`; - the existing `migrationDirectory` / `migrationSourceDirectory` (unchanged; the umzug migrator
      reads them).
      The standalone migrator in phase 08 builds its Sequelize options from these same fields. While
      the app still runs on Sequelize, keep its extra fields in a separate `legacySequelize` key that
      phase 09 deletes.
- [x] **Config loader** (`src/environment/configs/databases.ts`): same env variable names. Use
      `satisfies DatabaseConnectionConfig`. Map `DB_USE_READ_WRITE_CLUSTER` and the `DB_READ_*`
      variables to MikroORM `replicas` (`preferReadReplicas` for reads outside a transaction).
      **Fix:** the replica default port 3306 becomes 5432.
- [x] **`DatabaseConfigService`** implements `MikroOrmOptionsFactory`:
  - [x] `driver: PostgreSqlDriver`, entities from the explicit list
        `src/databases/entities/default-connection-entities.ts` (empty for now; phase 03 fills it);
  - [x] `allowGlobalContext: false`, `registerRequestContext: false` (decisions 3 and 4);
  - [x] `debug` + `logger` routed to `LoggingService.debug(…, 'DatabaseModule')`, with query
        parameters, when `DB_DEBUG=true`;
  - [x] `forceUtcTimezone` / timezone matching today's `+00:00`;
  - [x] no MikroORM `migrations` options: migrations stay on umzug (decision 9).
- [x] **`DatabasesModule`** imports `MikroOrmModule.forRootAsync({ useClass: DatabaseConfigService })`
      next to `SequelizeModule`. It exports `MikroOrmModule`.
- [x] **Request context middleware** `src/databases/middlewares/request-context/request-context.middleware.ts`:
      reuse `RequestContext.currentRequestContext()` if one exists, otherwise
      `RequestContext.create(orm.em, next)`. Apply it to all routes (`'{*splat}'`) in
      `DatabasesModule.configure`. The e2e harness puts requests in a `TransactionContext`, which
      takes precedence (spike S1), so this middleware stays test-agnostic. Port it from
      `spike/mikro-orm`, together with `MikroOrmConfigService` (`ReflectMetadataProvider`,
      `driver: PostgreSqlDriver` on `forRootAsync`).
- [x] **Health**: add `MikroOrmHealthIndicator.pingCheck('database-default')` next to the Sequelize
      check. Phase 09 removes the Sequelize one. Keep the `GET /health` response shape.
- [x] **Entry points**: nothing to register for MikroORM (no global CLS binding). Leave
      `registerSequelizeCls()` until phase 09.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- The app boots. `GET /health` shows the database `up`. Boot `dist/main.js` in cluster mode too.
- `npm test` and `npm run test:e2e` give the same results as the baseline.
- The pool holds two connection sets for now (Sequelize + MikroORM). Note it in the Outcome. It ends
  in phase 09.

## Outcome

Run 2026-12-04 on `feature/oauth-hardening`, committed.

**Branch.** The OAuth stage (01, 02a, 10, 03) is done on `feature/oauth-hardening`, which was branched
from `feature/migrate-mikro-orm`; the two reach `master` together. Instead of rebasing onto
`master`, the MikroORM phases continue on `feature/oauth-hardening`. The baseline was refreshed on
it (`baseline.md`, commit `9b29608`).

**What changed**

- Installed `@mikro-orm/core`, `@mikro-orm/postgresql`, `@mikro-orm/decorators` `7.2.13` and
  `@mikro-orm/nestjs` `7.1.0`. No install scripts to approve. `npm ls pg`: one `pg@8.23.1`.
- `DatabaseConnectionConfig` is our own interface (`host`, `port`, `user`, `password`, `dbName`,
  `pool`, `timezone`, `debug`, `replicas`, and the two migration directories), and
  `DatabaseServerConfig` describes one server. The loader uses `satisfies`; `DB_HOST`,
  `DB_USERNAME` and `DB_NAME` go through `requiredEnv`; an invalid port fails at boot.
- Replicas: `DB_USE_READ_WRITE_CLUSTER=true` with `DB_READ_<FIELD>_SERVER_<n>`, in index order. A
  replica needs its host; any other field it leaves out is the primary's (it was `undefined` with
  port 3306). MikroORM gets `replicas` + `preferReadReplicas: true`.
- `DatabaseConfigService` now builds the MikroORM options (`PostgreSqlDriver`,
  `ReflectMetadataProvider`, entities from `src/databases/entities/default-connection-entities.ts`,
  `allowGlobalContext: false`, `registerRequestContext: false`, `forceUtcTimezone`, `timezone`,
  `debug: ['query', 'query-params']` with `DB_DEBUG`, log lines to `LoggingService` under
  `DatabaseModule`). The Sequelize options moved to `SequelizeConfigService`
  (`src/databases/services/sequelize-config/`, removed in phase 09).
- `DatabasesModule` registers `MikroOrmModule.forRootAsync` next to `SequelizeModule`, mounts
  `RequestContextMiddleware` on `'{*splat}'` and opens the MikroORM pool in `onModuleInit`.
- `GET /health` pings both connections under the same `database-default` key, so the response
  shape is unchanged.

**Differences from the plan**

- **No `legacySequelize` key.** `sequelizeOptionsFor(name, config)` builds the Sequelize options
  (dialect, replication, pool, timezone) from the same fields MikroORM reads, so there is nothing
  Sequelize-only to keep in config. Phase 08's standalone migrator can reuse it.
- **`MikroOrmModule` is not exported.** `forRootAsync` registers a global core module; exporting it
  from `DatabasesModule` fails at boot. `MikroORM` and `EntityManager` are injectable everywhere.
- **The MikroORM pool is opened at boot** (`orm.connect()` in `DatabasesModule.onModuleInit`).
  MikroORM 7 connects on the first query, and terminus's `MikroOrmHealthIndicator` reports a pool
  that was never opened as down ("Not connected to database"), so `/health` failed until then.
- **`ensureDatabase: false`.** MikroORM 7 defaults to creating a missing database at boot. Creating
  it stays `database:create`'s job (still broken until phase 08, see `baseline.md`).
- **Empty entity list.** `discovery.warnWhenNoEntities` is off while the list is empty (MikroORM
  throws otherwise); it turns itself back on when phase 03 registers entities.

**Two pools.** Each process holds a Sequelize pool and a MikroORM pool (`DB_POOL_CONNECTION_LIMIT`
each), so up to twice the connections until phase 09.

**Checks**

- `npm run build`, `typecheck`, `lint` pass.
- `dist/main.js` boots; `GET /health` → `{"status":"ok","info":{"database-default":{"status":"up",…}}}`.
  Cluster mode (2 workers) boots and reports healthy; with `DB_DEBUG=true` MikroORM queries are
  logged under `DatabaseModule`.
- `app:command` `migration:status` (8 up) and `route:list` work.
- `npm test`: 346 passed (baseline 341; the `DatabaseConfigService` spec became a
  `SequelizeConfigService` spec, plus a `databaseConfig` loader spec for replicas, defaults and
  required variables). `npm run test:e2e`: 96 passed, same as the baseline.
