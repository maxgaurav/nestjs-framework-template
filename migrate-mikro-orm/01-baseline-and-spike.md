# 01 — Baseline and go/no-go spike

**Status: done, GO** on branch `feature/migrate-mikro-orm` (spike on `spike/mikro-orm`). See "Outcome" at the end.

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
- [x] **Spike** on a separate branch (`spike/mikro-orm`, thrown away afterwards). Install the target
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

- [x] **Confirm the exact v7 API names** used later in this plan, and correct the phase files where
      they differ: the `@mikro-orm/decorators/legacy` imports, `RequestContext` / `@EnsureRequestContext()`,
      `em.transactional` options, `populateWhere`, `raw()` / `sql` helpers, `@Formula`,
      `findOneOrFail` error class (`NotFoundError`), and the schema generator's
      `createDatabase` / `dropDatabase` / update-diff methods.
- [x] **Write the GO / NO-GO decision** under "Outcome".

## Check

- S1–S4 must all pass for GO. Any failure there is NO-GO.
- A failure in S5–S11 is acceptable only with a documented workaround in the relevant phase file.

## NO-GO fallback

Stay on Sequelize and do only the parts that do not depend on the ORM switch:

1. Replace `cls-hooked` with an `AsyncLocalStorage`-backed namespace for `Sequelize.useCLS`.
2. Add `whereHas` / `whereDoesntHave` / `withCount` helpers built from association metadata, so
   relation filters are parameterized instead of string literals.
3. Rename the legacy `*RepoService` classes to repositories.

## Outcome (2026-11-24): **GO**

Spike on branch `spike/mikro-orm` (`e2c442f`, kept for reference): MikroORM 7.2.11 runs next to
Sequelize. It has three spike entities (`UserEntity`, `ClientEntity`, `AccessTokenEntity`, with a
deliberate User ↔ AccessToken circular import), a probe controller, and two e2e specs
(`test/spike/`). With both ORMs registered, all 75 unit files (277 tests) and 12 e2e files (69 tests,
the original 56 plus 13 spike tests) pass, and build, typecheck and lint are clean.

| # | Result | Notes |
| - | ------ | ----- |
| S1 | ✅ | Test data, request data and direct queries share one transaction, rolled back afterwards. **Needs `TransactionContext.create(testEm, next)` in the test middleware**, not `RequestContext.create`: the latter **forks** the EntityManager, and a fork leaves the transaction (the request saw none of the test's rows). Context resolution prefers the transaction context, so the app's own request-context middleware can stay as it is |
| S2 | ✅ | A failed request rolls back only its savepoint. Earlier test data survives. No callbacks run |
| S3 | ✅ after a fix | **Unit-of-Work gotcha.** A nested `transactional()` fork shares the parent's pending changes. Its flush wrote the *outer* scope's unflushed user inside the savepoint, the savepoint rolled back, and the outer scope then treated that user as persisted: **silent data loss**. Fix: `createManaged` flushes the current scope before opening a nested one. After commit: callbacks run once their scope commits, a failed nested scope drops its own, and outside a test transaction the request really commits and then runs them |
| S4 | ✅ | Concurrent requests get separate forks. With `allowGlobalContext: false`, the global EntityManager throws outside a context |
| S5 | ✅ | `$some` → `id IN (select … inner join …)`, `$none` → `id NOT IN (…)` (confirms `whereExists` for negative filters, phase 06). `raw((alias) => 'exists (… ?)', [param])` as a condition-only key works, with bound parameters |
| S6 | ✅ | Lazy `@Formula((cols, table) => …)` can be selected with `populate`, filtered and ordered; it is absent unless asked for |
| S7 | ✅ | `findAndCount` + `populate` of a collection + `limit`: correct count, no duplicate roots |
| S8 | ✅ | An `afterUpdate` subscriber gets `changeSet.payload` = `['email', 'updated_at']` |
| S9 | ✅ | The unchanged six umzug migrations run, roll back 2 and re-run on a **standalone, model-free `Sequelize`**. `orm.schema.ensureDatabase()` creates a missing database **through the `postgres` maintenance database** (the `database:create` fix). The schema diff of entities against the migrated database is **names only**: FK constraint names, the unique constraint name (`users_email_key`) and the two undeclared FK indexes. Column types, nullability and defaults all match |
| S10 | ✅ | tsgo build, TS 7 typecheck, Vitest and oxlint accept `@mikro-orm/decorators/legacy` with `emitDecoratorMetadata`. `dist/main.js` boots, `/health` up. The circular entity import loads fine with thunks + `Ref<>`. **Class fields with initializers (`useDefineForClassFields`, target ES2023) do not break hydration** (unlike Sequelize's `declare` problem) |
| S11 | ✅ | `npm ls pg`: one deduped `pg@8.23.1`. Ids map to numbers with `BigIntType('number')` |

Confirmed v7 API names: `@mikro-orm/decorators/legacy` (incl. `ReflectMetadataProvider`),
`RequestContext.create`, `TransactionContext.create`, `em.transactional` (nested = savepoint by
default), `em.getContext(false)`, `raw()` / `sql` keys, `@Formula(cb, { lazy: true })`,
`NotFoundError`, `orm.schema.ensureDatabase()` / `dropDatabase()` / `getUpdateSchemaSQL({ dropTables: false })`,
`Opt<T>`.

Smaller findings:

- Properties the database or `onCreate` fills, or that have an initializer (`created_at`,
  `updated_at`, `is_revoked`), need `Opt<T>`. Otherwise `em.create()` requires them at compile time.
- A fork made inside a transaction is **outside** it. Test assertions use the transaction's own
  EntityManager after `em.clear()`.
- Requests inside a test transaction share its EntityManager. Each `createManaged` forks it, so route
  transactions keep their own unit of work.
- Specs that build their own connections (not through `ConfigModule`) load `.env` with
  `process.loadEnvFile()`.

The findings are folded into phases 02, 03, 04 and 06.
