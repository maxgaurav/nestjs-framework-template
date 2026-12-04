# 09 — Remove Sequelize

**Status: done.**

Goal: no Sequelize code, packages or configuration remain.

## Tasks

- [x] **Uninstall** `sequelize-typescript`, `@nestjs/sequelize`, `nestjs-sequelize-paginate`,
      `cls-hooked`, `@types/cls-hooked`. **Keep** `sequelize`, `umzug` and `pg-hstore` for the
      unchanged migrations (decision 9). Keep `pg` and `@types/pg` only if something still imports
      them directly.
- [x] **Delete:**
  - [x] `src/databases/models/` (all five models, `BaseModel`, `DatesMapping`);
  - [x] `src/databases/model-bootstrap/` (`ModelBootstrapModule`, `DefaultConnectionModels`);
  - [x] `src/helpers/sequelize-namespace/` and the `registerSequelizeCls()` calls in `main.ts`,
        `cli.ts`, `tinker.ts`, `test/basic-e2e-setup.ts`;
  - [x] the `SequelizeModule` import in `DatabasesModule`, the `legacySequelize` config key, and
        `SequelizeHealthIndicator`;
  - [x] remaining Sequelize-only specs.
- [x] **`registerPgTypeParsers()`**: keep it if raw queries rely on INT8 → number. Otherwise delete it
      (entities map bigint themselves). Record the choice.
- [x] **Rename** what still says "model" for entities (`AGENTS.md` handles the docs in phase 10).

## Check

- `grep -rlE "from '(sequelize|umzug)'" src test` lists **only** the migrator
  (`src/cli-commands/services/migrator-factory/`), the migration files, `migration.stub` and the
  migration command specs. Add this check to CI (phase 10), so app code cannot start using
  Sequelize again.
- `grep -rniE "sequelize-typescript|@nestjs/sequelize|cls-hooked|nestjs-sequelize-paginate|rejectOnEmpty|\\\$get\(" src test`
  returns nothing.
- `npm ls` shows `sequelize` / `umzug` only as direct dependencies for migrations. `npm ci` from a
  clean checkout works.
- `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e` are clean.
- One connection pool per process: check the Postgres connection count after boot.

## Outcome

Done.

- Uninstalled `sequelize-typescript`, `@nestjs/sequelize`, `cls-hooked`, `@types/cls-hooked` and
  `@types/pg` (`nestjs-sequelize-paginate` went in phase 06). Kept `sequelize`, `umzug`,
  `pg-hstore` and `pg`: nothing in the app imports `pg`, but Sequelize's postgres dialect loads it
  for the migrator.
- Deleted `src/databases/models/`, `src/databases/model-bootstrap/`,
  `src/helpers/sequelize-namespace/`, `src/databases/services/sequelize-config/` (with its spec),
  `src/interfaces/sequelize-pagination.interface.ts`, the `SequelizeModule` in `DatabasesModule`,
  the Sequelize health check (`/health` keeps its `database-default` key, now from MikroORM only)
  and the `registerSequelizeCls()` calls in `main.ts`, `cli.ts`, `tinker.ts` and the e2e setup.
- **Migrations:** seven files imported `DataType` from `sequelize-typescript`, which is a re-export
  of sequelize's `DataTypes`. The import line is now
  `import { DataTypes as DataType } from 'sequelize'`; nothing else in them changed, and
  `pg_dump --schema-only` after `migration:run` still matches `baseline-schema.sql`. The stub's hint
  points at `DataTypes` from `sequelize`. (This relaxes phase 08's "byte-for-byte" check by one
  import line rather than keeping an ORM package for a re-export.)
- **`registerPgTypeParsers()` deleted.** Entities map `bigint` themselves (`BigIntType('number')`)
  and the count formula is typed `integer`; no app code runs raw SQL that returns `int8`. A raw
  `em.execute('select count(*) …')` now returns a string, as `pg` does by default.
- Renamed the remaining "model" wording (a spec title, the coverage exclude now names
  `src/databases/entities/**`, and drops the deleted `paginate-overwrite` path).
- Checks:
  - `grep -rlE "from '(sequelize|umzug)'" src test` lists only the migrations, the migrator, the
    `make-migration` service and stub, and the schema-parity e2e spec;
  - the forbidden-package grep returns nothing;
  - build, typecheck, lint, unit (338), e2e (113), `migration:check` clean, tinker works;
  - **one connection** to the database after `dist/main.js` boot (two before: one per ORM).
- AGENTS.md still describes Sequelize models and cls-hooked; phase 10 rewrites those sections.
