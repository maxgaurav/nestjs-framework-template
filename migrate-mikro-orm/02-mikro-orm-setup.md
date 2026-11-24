# 02 — MikroORM setup next to Sequelize

**Status: not started.**

Goal: MikroORM is configured, connected and health-checked, while Sequelize keeps serving the app.
Nothing reads or writes through MikroORM yet.

## Tasks

- [ ] **Install** `@mikro-orm/core`, `@mikro-orm/postgresql`, `@mikro-orm/decorators`,
      `@mikro-orm/migrations` (`^7.2`) and `@mikro-orm/nestjs` (`^7.1`). Approve any install scripts
      in `allowScripts`. Run `npm ls pg` and dedupe to one copy (README risk table).
- [ ] **Config types** (`src/environment/environment-types.interface.ts`):
      `DatabaseConnectionConfig` stops extending `SequelizeModuleOptions` and becomes our own
      interface:
      - host, port, user, password, dbName;
      - pool `min` / `max`, timezone, `debug`;
      - `replicas`;
      - migration paths: compiled `dist/` path, TypeScript `src/` path (for `migration:make`), table name.
      While both ORMs run, keep the Sequelize fields in a separate `legacySequelize` key that phase 09
      deletes.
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
  - [ ] `migrations` options (paths, `tableName: 'mikro_orm_migrations'`, `transactional: true`,
        `allOrNothing: true`). The CLI moves over in phase 08.
- [ ] **`DatabasesModule`** imports `MikroOrmModule.forRootAsync({ useClass: DatabaseConfigService })`
      next to `SequelizeModule`. It exports `MikroOrmModule`.
- [ ] **Request context middleware** `src/databases/middlewares/request-context/request-context.middleware.ts`:
      reuse `RequestContext.currentRequestContext()` if one exists, otherwise
      `RequestContext.create(orm.em, next)`. Apply it to all routes in `DatabasesModule.configure`.
      This is the middleware the phase 04 test harness relies on.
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
