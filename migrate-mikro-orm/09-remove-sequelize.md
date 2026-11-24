# 09 — Remove Sequelize

**Status: not started.**

Goal: no Sequelize code, packages or configuration remain.

## Tasks

- [ ] **Uninstall** `sequelize-typescript`, `@nestjs/sequelize`, `nestjs-sequelize-paginate`,
      `cls-hooked`, `@types/cls-hooked`. **Keep** `sequelize`, `umzug` and `pg-hstore` for the
      unchanged migrations (decision 9). Keep `pg` and `@types/pg` only if something still imports
      them directly.
- [ ] **Delete:**
  - [ ] `src/databases/models/` (all five models, `BaseModel`, `DatesMapping`);
  - [ ] `src/databases/model-bootstrap/` (`ModelBootstrapModule`, `DefaultConnectionModels`);
  - [ ] `src/helpers/sequelize-namespace/` and the `registerSequelizeCls()` calls in `main.ts`,
        `cli.ts`, `tinker.ts`, `test/basic-e2e-setup.ts`;
  - [ ] the `SequelizeModule` import in `DatabasesModule`, the `legacySequelize` config key, and
        `SequelizeHealthIndicator`;
  - [ ] remaining Sequelize-only specs.
- [ ] **`registerPgTypeParsers()`**: keep it if raw queries rely on INT8 → number. Otherwise delete it
      (entities map bigint themselves). Record the choice.
- [ ] **Rename** what still says "model" for entities (`AGENTS.md` handles the docs in phase 10).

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

_Not run yet._
