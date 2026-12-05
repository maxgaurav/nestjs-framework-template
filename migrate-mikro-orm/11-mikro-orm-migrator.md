# 11 — Migrations on MikroORM's migrator, written with Kysely's schema builder

**Status: done (2026-12-05).** Replaces decision 9.

## Why

Decision 9 kept umzug, Sequelize's `QueryInterface` and `SequelizeMeta` only so that projects
already built on the template would not need a migrations-table changeover. The template is now
treated as a starting point for new projects, so that reason no longer holds, and keeping it cost
a second database stack (`sequelize`, `umzug`, `pg-hstore`, a separate connection and config).

## Decisions (from the user)

- **The flow does not change:** `migration:make <name>` writes an empty migration, it is written
  by hand, `migration:run` applies it. **Entities never generate migrations** and never dictate
  what a table looks like. `migration:check` stays a read-only guard.
- **A builder, not raw SQL:** projects built on the template sometimes use another database, so
  migrations use Kysely's schema builder (MikroORM 7 is built on Kysely), with ``sql`...` `` for
  what the builder cannot express.
- **Squash:** the eight old migrations became one initial migration.

## Spike (before building)

On a scratch database, with MikroORM's migrator and Kysely from `getEntityManager().getKysely()`:

| Check | Result |
| ----- | ------ |
| A migration fails after a Kysely `createTable` | ✅ the table is gone: Kysely runs on the migration's transaction |
| Kysely schema call, raw ``sql`...` `` and a builder insert | ✅ run in the order written; `down()` reverts |
| `allOrNothing`: the second migration of a run fails | ✅ the first one is rolled back too; nothing recorded |

## Outcome

- `@mikro-orm/migrations` and `kysely` (0.29.9, the version MikroORM uses) added; `sequelize`,
  `umzug`, `pg-hstore` and `pg` removed (the driver brings its own `pg`). oxlint bans `sequelize`,
  `umzug` and `sequelize-typescript` imports everywhere.
- `BaseMigration` (`src/databases/base-migration/`): `this.schema` (Kysely schema builder) and
  `this.db` (Kysely on the migration's transaction); `up()` / `down()` are abstract. `addSql()`
  is documented as off-limits (it runs after `up()` returns, out of order with the builder).
- `DatabaseConfigService`: `extensions: [Migrator]`, `migrations` with `path` / `pathTs` from
  `migrationDirectory`, transactional, all-or-nothing, no snapshot. `dynamicImportProvider` is
  set in our source so migration files load through the running loader (Vitest, or
  `register-ts` under `app:command`), which maps their `.js` imports to `.ts`.
- `MigratorService` replaces `MigratorFactoryService`: `up`, `down(steps)` (one `down()` per
  step), `executedNames`, `fileNames`, and `dropAllTables` (Kysely introspection, `drop table …
  cascade`, portable) for `migration:refresh`. It first checks that the configured database is
  reachable: MikroORM's migrator calls `ensureDatabase()` and would otherwise **create** a missing
  database, even from the read-only `migration:status` or with a mistyped `DB_NAME`.
- `migration:make` writes `<timestamp>-<name>.ts` exporting `Migration<timestamp><Name>` from the
  new stub (commented builder examples); names are validated. Unit spec for the naming. Migration
  names are recorded without extension, so `src` and `dist` agree.
- One migration per table, as before, keeping the original timestamps and names
  (`AddUUIDExtension`, `CreateUsersTable`, `CreateOauthClientsTable`,
  `CreateOauthAccessTokensTable`, `CreateOauthRefreshTokensTable`, `CreateOauthChallenges`),
  rewritten with the builder; the later redirect-URI, scope and hashed-secret changes are folded
  into each table's create (shared `timestamps` / `foreignKeyIndex` helpers in
  `src/databases/migration-helpers/`). Two clean-ups (entities updated): `oauth_refresh_tokens.access_token_id` is `varchar(100)` like the
  id it references (was 255), and the challenge foreign keys follow the
  `<table>_<column>_<referenced>_fk` pattern. `pg_dump` against `baseline-schema.sql` differs only
  in these, the migrations table, and `password` losing an explicit `DEFAULT NULL`.
- The legacy plain-secret hashing migration and its e2e test are gone (no plain secrets in a new
  project). The CLI e2e rolls back `--till 1`.
- Checks: build, typecheck, lint, unit (341), e2e (112), schema parity, every migration command
  from `app:command` and `dist/cli.js` on a scratch database, a generated stub compiles, runs and
  rolls back, `dist/main.js` boots and `/health` is up.
- **Existing databases** (the dev database `nestjstemplate`) still have `SequelizeMeta` and the old
  tables: run `migration:refresh` on them (drops their data).
