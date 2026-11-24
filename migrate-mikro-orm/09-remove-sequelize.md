# 09 — Remove Sequelize

**Status: not started.**

Goal: no Sequelize code, packages or configuration remain.

## Tasks

- [ ] **Uninstall** `sequelize`, `sequelize-typescript`, `@nestjs/sequelize`,
      `nestjs-sequelize-paginate`, `cls-hooked`, `@types/cls-hooked`, `umzug`, `pg-hstore`. Keep `pg`
      (driver) and `@types/pg` only if something still imports them directly.
- [ ] **Delete:**
  - [ ] `src/databases/models/` (all five models, `BaseModel`, `DatesMapping`);
  - [ ] `src/databases/model-bootstrap/` (`ModelBootstrapModule`, `DefaultConnectionModels`);
  - [ ] `src/helpers/sequelize-namespace/` and the `registerSequelizeCls()` calls in `main.ts`,
        `cli.ts`, `tinker.ts`, `test/basic-e2e-setup.ts`;
  - [ ] the old umzug migrator code and the `SequelizeStorage` usage;
  - [ ] the `SequelizeModule` import in `DatabasesModule`, the `legacySequelize` config key, and
        `SequelizeHealthIndicator`;
  - [ ] remaining Sequelize-only specs.
- [ ] **`registerPgTypeParsers()`**: keep it if raw queries rely on INT8 → number. Otherwise delete it
      (entities map bigint themselves). Record the choice.
- [ ] **Rename** what still says "model" for entities (`AGENTS.md` handles the docs in phase 10).

## Check

- `grep -rniE "sequelize|cls-hooked|umzug|SequelizeMeta|rejectOnEmpty|\\\$get\(" src test` returns
  nothing (or only intended mentions, such as the adoption note).
- `npm ls` has no Sequelize packages. `npm ci` from a clean checkout works.
- `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e` are clean.
- One connection pool per process: check the Postgres connection count after boot.

## Outcome

_Not run yet._
