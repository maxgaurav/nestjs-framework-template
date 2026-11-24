# 01 — Baseline and go/no-go spike

**Status: in progress** on branch `feature/migrate-mikro-orm`. Baseline recorded; spike next.

Goal: record where we start, then prove the risky parts on a throwaway branch before committing to the
migration. This phase is a **gate**: the outcome is GO or NO-GO.

## Tasks

- [x] **Branch** `feature/migrate-mikro-orm` from `master`.
- [x] **Record the baseline** in [`baseline.md`](./baseline.md):
  - [x] pass/fail and timings of `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`,
        `npm run test:e2e`;
  - [x] `npm run app:command -- route:list` → `baseline-routes.txt`;
  - [x] `GET /api-documentation/v1-json` → `baseline-openapi.json`;
  - [x] `pg_dump --schema-only` of a freshly migrated database → `baseline-schema.sql`
        (phase 03 checks entity parity against it);
  - [x] `npm run app:command -- migration:status` output.
- [ ] **Spike** on a separate branch (`spike/mikro-orm`, thrown away afterwards). Install the target
      packages next to Sequelize, map `UserEntity` and `AccessTokenEntity` only, and prove each item:

  | # | Must work | Pass condition |
  | - | --------- | -------------- |
  | S1 | Test rollback (decision 3) | A `managedTransaction`-style helper: a factory insert, a supertest request that inserts, and a direct query all run in one transaction. Everything is gone after rollback |
  | S2 | Savepoints | A route `em.transactional()` inside the test transaction commits into it (visible to the test) and a failing request rolls back only its own changes |
  | S3 | After-commit queue (decision 5) | A callback registered in the request scope runs after that scope commits, and never on rollback |
  | S4 | No context leaks | Two concurrent requests get separate identity maps. Use outside a context throws (with `allowGlobalContext: false`) |
  | S5 | Relation filters | `$some` with nested conditions, and a raw `EXISTS` key fragment using the alias callback, both parameterized. Log the generated SQL |
  | S6 | Computed columns | A lazy `@Formula` that can be selected, filtered and ordered |
  | S7 | Pagination | `findAndCount` + `limit`/`offset` with `populate`, without duplicate rows |
  | S8 | Change set | An `afterUpdate` subscriber sees which fields changed |
  | S9 | Unchanged migrations | The existing umzug migrator runs on a standalone, model-free `Sequelize` instance while the app uses MikroORM. The MikroORM schema diff against the migrated database is available (for `migration:check`) |
  | S10 | Tooling | `npm run build` (tsgo), `npm run typecheck`, Vitest and oxlint all accept the entity decorators; the app boots from `dist/main.js` |
  | S11 | `pg` | `npm ls pg` shows one deduped copy; INT8 ids come back as numbers |

- [ ] **Confirm the exact v7 API names** used later in this plan, and correct the phase files where
      they differ: the `@mikro-orm/decorators/legacy` imports, `RequestContext` / `@EnsureRequestContext()`,
      `em.transactional` options, `populateWhere`, `raw()` / `sql` helpers, `@Formula`,
      `findOneOrFail` error class (`NotFoundError`), and the schema generator's
      `createDatabase` / `dropDatabase` / update-diff methods.
- [ ] **Write the GO / NO-GO decision** under "Outcome".

## Check

- S1–S4 must all pass for GO. Any failure there is NO-GO.
- A failure in S5–S11 is acceptable only with a documented workaround in the relevant phase file.

## NO-GO fallback

Stay on Sequelize and do only the parts that do not depend on the ORM switch:

1. Replace `cls-hooked` with an `AsyncLocalStorage`-backed namespace for `Sequelize.useCLS`.
2. Add `whereHas` / `whereDoesntHave` / `withCount` helpers built from association metadata, so
   relation filters are parameterized instead of string literals.
3. Rename the legacy `*RepoService` classes to repositories.

## Outcome

_Not run yet._
