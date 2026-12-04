# 08 — Database CLI next to the unchanged migrations

**Status: not started.**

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

- [ ] **Standalone Sequelize in the migrator.** `MigratorFactoryService` stops injecting the app's
      `@InjectConnection()` Sequelize, which goes away in phase 09:
  - it builds its own `new Sequelize(...)` from `databases.default` (host, port, user, password,
    database, timezone, logging through `LoggingService` when `DB_DEBUG=true`), with no models,
    no CLS, a small pool, and closes it when the command ends;
  - umzug gets the same `context` (`QueryInterface`), `storage` (`SequelizeStorage`) and
    per-migration `up` / `down` wiring as today;
  - `executedNames()` still reads `SequelizeMeta` directly, so `status` can report `missing`.
- [ ] **`migration:refresh`** uses the same standalone instance: drop schema objects, then run every
      migration (same behaviour as now).
- [ ] **`database:create` / `database:drop`**: connect to the `postgres` maintenance database, not the
      target, and run `CREATE` / `DROP DATABASE` with a quoted identifier. **This fixes the known
      issue**: `database:create` fails on a fresh checkout today. Use MikroORM's schema generator
      (`createDatabase` / `dropDatabase`) if phase 01 confirms it connects to the maintenance
      database; otherwise use the standalone `Sequelize` / `pg` client.
- [ ] **`migration:check` (new, read-only).** Boots the app's MikroORM and asks the schema generator
      for the SQL needed to make the migrated database match the entities. It exits 1 and prints
      that SQL when the result is not empty. Phase 10 runs it in CI after `migration:run`.
- [ ] **Commands that use repositories** run inside a request context and a managed transaction
      (`RequestContext.create` + `createManaged`, or `@EnsureRequestContext()` on the service):
  - `seeder` (same seeder interface; seeders use repositories, no EntityManager passed around);
  - `oauth:generate-client` and `oauth:client:update` (`ClientRepository`, OAuth phase 01);
  - `tinker` opens one context for the REPL session and exposes `em` and the repositories.
- [ ] The two migrations added by OAuth phases 01 and 02a stay as they are, like the original six.
- [ ] **Specs**: keep the migration command specs. They should now construct the standalone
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

_Not run yet._
