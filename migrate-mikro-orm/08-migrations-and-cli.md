# 08 — Migrations and database CLI

**Status: not started.**

Goal: migrations run on MikroORM's migrator, with the same command names and options, controlled
`up` / `down`, and a CI check that entities and migrations agree.

## Migration format

- Files stay in `src/databases/migrations/` with their current names (`YYYYMMDDHHmmss-Name.ts`). Use a
  custom `fileName` for new ones so the naming stays the same.
- Each file exports a class extending `Migration` with `up()` and `down()` that call `this.addSql(…)`.
- Compiled `.js` files in `dist/` and `.ts` sources record **the same name**, as
  `listMigrationFiles` does today, so a build does not show everything as pending.
- Executed migrations are recorded in `mikro_orm_migrations` (replaces `SequelizeMeta`).

## Tasks

- [ ] **Rewrite the eight migrations** as SQL migrations that create the same schema (UUID extension,
      users, oauth clients, access tokens, refresh tokens, authorization challenges, plus OAuth
      hardening 01 (redirect URIs, code expiry, `scopes`) and 02a (client secrets hashed in place,
      irreversible `down`)), each with a `down`. Check against `baseline-schema.sql`: a fresh `migration:run` then `pg_dump --schema-only`
      must match, apart from the migrations table.
- [ ] **`MigratorFactoryService` → `MigratorService`** on `orm.migrator` (names confirmed in phase 01).
      Keep `listMigrationFiles` semantics, and keep reading executed names straight from the table so
      `status` can report `missing` files.
- [ ] **Commands** (same names, options, output and exit codes; a failing command exits with 1):

  | Command | New implementation |
  | ------- | ------------------ |
  | `migration:make <name>` | Writes the stub. **`--diff`** writes `up`/`down` from the entity/schema diff |
  | `migration:run` | `migrator.up()` |
  | `migration:rollback [--till N]` | `migrator.down()` N steps (keep the number parsing fixed in the upgrade) |
  | `migration:refresh` | Drop all schema objects including the migrations table, then `up()` |
  | `migration:status` | `up` / `pending` / `missing`. Read-only. Works on an empty database |
  | `migration:check` (new) | Exits 1 when the entities need SQL the migrations do not contain. Added to CI in phase 10 |
  | `database:create` / `database:drop` | Schema generator `createDatabase` / `dropDatabase` (connects to the maintenance database) |
  | `seeder` | Same seeder interface. Runs inside `RequestContext.create` + `createManaged`, so seeders use repositories without passing an EntityManager |
  | `oauth:generate-client` | Uses `ClientRepository` inside a request context + managed transaction |

- [ ] **Every CLI command that touches the database runs inside a request context**, either from a
      shared wrapper in the command runner or with `@EnsureRequestContext()` on the service.
      `tinker` creates one context for the REPL session and exposes `em` and the repositories.
- [ ] **Stub** (`migration.stub`): a `Migration` class with commented `this.addSql` examples, compiling
      under `noUnusedParameters`.
- [ ] **Adoption note for derived projects** (documentation only, in AGENTS.md / this file): to move
      an existing database, create `mikro_orm_migrations`, insert one row per name in `SequelizeMeta`,
      run `migration:status` to confirm nothing is pending, then drop `SequelizeMeta`.
- [ ] Update or replace the CLI service specs (`create-database`, `drop-database`,
      `refresh-migration`, `migration-status`, `seeder`) following AGENTS.md test rules. Add an e2e
      or integration test that runs `run → status → rollback → status` on a scratch database.

## Check

- On a fresh database: `database:create`, `migration:run`, `migration:status` (all `up`),
  `migration:rollback --till 2`, `migration:status`, `migration:refresh`, `migration:check` (clean)
  all work, from both `npm run app:command` and the built `dist/cli.js`.
- `migration:make test --diff` with no entity changes writes nothing (or an empty migration, as
  documented).

## Outcome

_Not run yet._
