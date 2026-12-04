# 08 — Database CLI next to the unchanged migrations

**Status: done.**

Goal: the migration pattern stays exactly as it is (decision 9), while it stops depending on the
app's Sequelize setup. The other database commands move to MikroORM.

## What does not change

- The six files in `src/databases/migrations/`, and the format of new ones:
  `export default { up, down }`, steps receiving `(queryInterface, Sequelize)`.
- `migration.stub`, `listMigrationFiles` (`.ts` and `.js` recorded under the same `.ts` name).
- The `SequelizeMeta` table.
- Command names, options, output and exit codes: `migration:make`, `migration:run`,
  `migration:rollback [--till N]`, `migration:refresh`, `migration:status` (`up` / `pending` /
  `missing`, works on an empty database).

## Tasks

- [x] **Standalone Sequelize in the migrator.** `MigratorFactoryService` stops injecting the app's
      `@InjectConnection()` Sequelize, which goes away in phase 09:
  - it builds its own `new Sequelize(...)` from `databases.default` (host, port, user, password,
    database, timezone, logging through `LoggingService` when `DB_DEBUG=true`), with no models,
    no CLS, a small pool, and closes it when the command ends;
  - umzug gets the same `context` (`QueryInterface`), `storage` (`SequelizeStorage`) and
    per-migration `up` / `down` wiring as today;
  - `executedNames()` still reads `SequelizeMeta` directly, so `status` can report `missing`.
- [x] **`migration:refresh`** uses the same standalone instance: drop schema objects, then run every
      migration (same behaviour as now).
- [x] **`database:create` / `database:drop`**: connect to the `postgres` maintenance database, not the
      target, and run `CREATE` / `DROP DATABASE` with a quoted identifier. **This fixes the known
      issue**: `database:create` fails on a fresh checkout today. Use MikroORM's schema generator
      (`createDatabase` / `dropDatabase`) if phase 01 confirms it connects to the maintenance
      database; otherwise use the standalone `Sequelize` / `pg` client.
- [x] **`migration:check` (new, read-only).** Boots the app's MikroORM and asks the schema generator
      for the SQL needed to make the migrated database match the entities. It exits 1 and prints
      that SQL when the result is not empty. Phase 10 runs it in CI after `migration:run`.
- [x] **Commands that use repositories** run inside a request context and a managed transaction
      (`RequestContext.create` + `createManaged`, or `@EnsureRequestContext()` on the service):
  - `seeder` (same seeder interface; seeders use repositories, no EntityManager passed around);
  - `oauth:generate-client` and `oauth:client:update` (`ClientRepository`, OAuth phase 01);
  - `tinker` opens one context for the REPL session and exposes `em` and the repositories.
- [x] The two migrations added by OAuth phases 01 and 02a stay as they are, like the original six.
- [x] **Specs**: keep the migration command specs. They should now construct the standalone
      migrator instead of mocking the app connection. Add an integration test on a scratch database:
      `database:create → migration:run → status → rollback --till 2 → status → refresh →
      migration:check → database:drop`.

## Check

- The six migration files are byte-for-byte unchanged (`git diff --stat master -- src/databases/migrations`
  is empty).
- On a scratch database, run every command from both `npm run app:command` and `dist/cli.js`:
  `database:create`, `migration:run`, `migration:status` (all `up`), `migration:rollback --till 2`,
  `migration:status`, `migration:refresh`, `migration:check` (clean), `database:drop`.
- After `migration:run`, `pg_dump --schema-only` matches `baseline-schema.sql`.

## Outcome

Done.

- `MigratorFactoryService` opens its own Sequelize from `databases.default`
  (`migrationConnectionOptions`: primary only, no models, no CLS, pool max 2, logging through the
  Nest logger when `DB_DEBUG=true`) on first use and closes it in `onModuleDestroy`. umzug wiring,
  `SequelizeStorage` and `executedNames()` are unchanged. umzug's log lines now go through
  `logger.log(message, 'Migrator')` (the old wiring printed a stray `LOG undefined`).
- `migration:refresh` drops tables and enums through the migrator's connection, then runs every
  migration.
- `database:create` / `database:drop`: `DatabaseAdminService` builds a short-lived MikroORM from
  `DatabaseConfigService` options and uses the schema generator (`ensureDatabase`,
  `dropDatabase`), which run on the `postgres` maintenance database. Both run through
  `DatabaseCommandsModule` (EnvironmentModule only, `DATABASE_COMMANDS` in `cli.ts`), not the app:
  the app connects at boot, which fails before the database exists and holds a session that
  `DROP DATABASE` refuses. `database:create` on an existing database logs "already exists" and
  exits 0. **The known fresh-checkout issue is fixed.**
- `migration:check` (new): `getUpdateSchemaSQL({ safe: false, dropTables: false })` inside a forked
  request context; exits 1 with the SQL when not empty. Tables no entity maps (`SequelizeMeta`, a
  removed entity's table) are not reported.
- `seeder:seed` runs each seeder in its own `createManaged`. `oauth:generate-client` /
  `oauth:client:update` already did (phase 05).
- `tinker`: `allowGlobalContext` is switched on for the REPL session only and `em` is exposed;
  repositories work as in the app (`get(UserRepository).findByEmail(...)`).
- Specs: the `create-database`, `drop-database` and `refresh-migration` "should be defined" specs
  mocked the app's Sequelize connection token and were deleted; `test/cli/database-commands.e2e-spec.ts`
  replaces them. It runs every command as a separate `app:command` process on a scratch database:
  create (twice), status, run, status, check, rollback `--till 2`, status, check (fails), refresh,
  status, check, drop, status (fails). Migration counts come from the files, so new migrations do
  not break it.
- The original six migrations and the two OAuth ones are unchanged (`git diff master` only shows
  the two OAuth migrations added on this branch).
- Manual run on a scratch database with `dist/cli.js` as well as `app:command`; `migration:check`
  printed `alter table "users" add constraint "users_email_key" …` and exited 1 after the
  constraint was dropped by hand. `pg_dump --schema-only` after `migration:run` matches
  `baseline-schema.sql`.
- New-project simplification: no fallback to the app's Sequelize connection in the migrator.
- Checks: build, typecheck, lint, unit (341), e2e (113).
