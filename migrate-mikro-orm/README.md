# Migration plan: Sequelize → MikroORM 7

Status: **done** (2026-12-05), on branch `feature/oauth-hardening` (branched from
`feature/migrate-mikro-orm` for the OAuth stage). Every phase is complete; MikroORM is the only ORM,
and since phase 11 it also runs the migrations: Sequelize and umzug are gone.
Plan written 2026-11-24 against `master` @ `3b87f62`.

Docs:
[MikroORM](https://mikro-orm.io/docs) ·
[NestJS integration](https://mikro-orm.io/docs/usage-with-nestjs) ·
[transactions](https://mikro-orm.io/docs/transactions) ·
[identity map and request context](https://mikro-orm.io/docs/identity-map) ·
[events](https://mikro-orm.io/docs/events) ·
[migrations](https://mikro-orm.io/docs/migrations)

## Why we are leaving Sequelize

**Sequelize is only being maintained.** It gets few upgrades and no meaningful new development, and
every Sequelize-related layer this template depends on is older still. This is a template for
projects that grow to around 100 tables, so its ORM has to have a future.

Checked on npm on 2026-11-24:

| Package                     | State                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `sequelize`                 | `6.37.8` is the latest release (2026-03-07). Only three releases since October 2024, all maintenance fixes            |
| `@sequelize/core` (v7)      | Still `7.0.0-alpha.48`, after several years in alpha. No stable date. Moving to it means rewriting every model anyway |
| `sequelize-typescript`      | `2.1.6`, last published November 2023. It is not the way forward to v7 (v7 ships its own decorators)                  |
| `cls-hooked`                | `4.2.2`, last published 2022. Built on the legacy `async_hooks.createHook` API, not `AsyncLocalStorage`               |
| `nestjs-sequelize-paginate` | `1.0.0`, last published 2022. We already import its `dist/` internals and override its service                        |

The template has also had to work around Sequelize under native ESM and strict TypeScript:

- columns and associations must be `declare` (a class field wipes loaded values; see the regression in
  `test/auth/authorization-code-flow.e2e-spec.ts`);
- models are listed by hand because the glob loader uses `require()`;
- circular associations need type-only aliases.

Two query limitations have come up again and again in projects built on this template (taxcure
`user.model.ts` / `user-repo.service.ts`):

- there is no relation-exists API, so each `whereHas` is a string literal that interpolates values;
- syncing child collections takes hundreds of lines of hand-written diff code.

Sequelize itself is **not** removed completely. The migrations keep their current umzug +
`QueryInterface` pattern (decision 9), which needs only the small, stable schema-building part of
`sequelize`. Models, repositories, transactions, pagination and tests move to MikroORM, and so do
the dependencies that are no longer maintained (`sequelize-typescript`, `cls-hooked`,
`nestjs-sequelize-paginate`).

## Why MikroORM (and not Prisma or Drizzle)

Scored against what the template needs:

| Need                                                                       | Sequelize     | **MikroORM 7**                                                   | Drizzle                     | Prisma                    |
| -------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------- | --------------------------- | ------------------------- |
| Relations + eager loading                                                  | ✅            | ✅                                                               | ✅                          | ✅                        |
| Relation exists with filters (`whereHas`)                                  | ❌ literals   | ✅ `$some` / `$none` / `$every`, raw `EXISTS` fragments          | 🟡 typed `exists()`, manual | ✅ `some` / `none`        |
| Default scopes + default relations                                         | ✅            | ✅ `@Filter` + populate presets                                  | ❌ build it                 | ❌                        |
| Simple pagination now, cursor later                                        | ✅ (package)  | ✅ `findAndCount`, `findByCursor`                                | ❌ build it                 | 🟡                        |
| Record events with change detection, after commit                          | ✅ hooks      | ✅ subscribers + change sets                                     | ❌ build it                 | ❌                        |
| Implicit transactions (no `transaction` passed around) + rollback per test | ✅ cls-hooked | ✅ request/transaction context (`AsyncLocalStorage`), savepoints | 🟡 adapter                  | 🟡 adapter, no savepoints |
| Migrations with `up` **and** `down`, status, rollback                      | ✅ umzug      | ✅ (we keep umzug, decision 9)                                   | ❌ no `down`                | ❌ no `down`              |
| Child collection sync                                                      | ❌ by hand    | ✅ Unit of Work diffs collections                                | ❌ by hand                  | ✅ nested writes          |
| Maintained, NestJS 12, ESM                                                 | ⚠️            | ✅ `@mikro-orm/nestjs` 7.1 (peer `^12`)                          | ✅                          | ✅                        |

MikroORM is the only option that covers every row natively. Its trade-offs:

- It uses Data Mapper with a Unit of Work instead of active record: there is no `save()`, and the
  transaction scope flushes changes.
- QueryBuilder join paths are less strictly typed than Drizzle's.

Phase 01 is a **go/no-go gate** for the risky part (test rollback through the request context).

## Current state (inventory)

| Area         | Today                                                                                                                                                                                                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ORM          | `sequelize` 6.35 + `sequelize-typescript` 2.1 + `@nestjs/sequelize` 12, PostgreSQL via `pg` 8                                                                                                                                                                     |
| Models       | 5 in `src/databases/models/` (`UserModel`, `ClientModel`, `AccessTokenModel`, `RefreshTokenModel`, `AuthorizationChallengeModel`), base classes `BaseModel` / `DatesMapping`, explicit list `DefaultConnectionModels`, statics injected by `ModelBootstrapModule` |
| Repositories | `UserRepository` (new style) + 4 legacy `*RepoService` under `src/auth/services/` (client, access token, refresh token, authorization challenge)                                                                                                                  |
| Transactions | `cls-hooked` namespace (`src/helpers/sequelize-namespace/`), `TransactionProviderService`, `TransactionInterceptor`, `@ReqTransaction()`, `req.scopeTransaction`                                                                                                  |
| After commit | `EventRegisterCallbackService` → `transaction.afterCommit()`                                                                                                                                                                                                      |
| Not found    | `rejectOnEmpty` → `EmptyResultError` → `notFoundPipe` / `NotFoundConverterInterceptor` / `WebGuard` → 404                                                                                                                                                         |
| Pagination   | `nestjs-sequelize-paginate` replaced by `OverwritePaginateService` (`PaginateOverwriteModule`), `PaginationResource`                                                                                                                                              |
| Migrations   | 6 umzug migrations (`QueryInterface`), `SequelizeMeta`, `MigratorFactoryService`. **Unchanged by this plan** (decision 9)                                                                                                                                         |
| DB CLI       | `database:create`, `database:drop`, `migration:make` / `run` / `rollback` / `refresh` / `status`, `seeder`, `oauth:generate-client`                                                                                                                               |
| Health       | `SequelizeHealthIndicator`                                                                                                                                                                                                                                        |
| Config       | `src/environment/configs/databases.ts`: pool, timezone, debug logging, read/write replicas                                                                                                                                                                        |
| Entry points | `registerSequelizeCls()` + `registerPgTypeParsers()` in `main.ts`, `cli.ts`, `tinker.ts`, `test/basic-e2e-setup.ts`                                                                                                                                               |
| Tests        | 75 unit specs, 10 e2e specs. E2E: one rolled-back transaction per test, requests join it (`managedTransaction`, `testingTransactionMiddleware`, `TestingTransactionInterceptor`)                                                                                  |
| Blast radius | 61 files in `src/` and `test/` import a Sequelize-related package                                                                                                                                                                                                 |

## Order with the OAuth hardening plan

This migration runs **between two stages** of `oauth-hardening-plan/` (see its README, order table):

- **Before this migration:** OAuth phases **01, 02a, 10 and 03** (security fixes, client registry,
  hashed client secrets, rate limits, cryptography upgrade, Passport removal).
- **After it:** OAuth 02b, 04, 05, 06, 07, 08 (refresh-token families, cookie mode, MFA, passkeys,
  SSO). They are written directly on MikroORM.

Phase 01 (baseline and spike, GO) ran on `a222dde`, before that OAuth stage. So the inventory above
and the phase 01 baseline are **out of date** when phase 02 starts: phase 02 first **refreshes the
baseline** on the current `master`. What the OAuth stage changes:

| Area                             | After OAuth 01, 02a, 10, 03                                                                                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `oauth_clients`                  | + `redirect_uris text[]`, `is_public boolean`, `scopes text[]`; `secret` nullable and holding a SHA-512 hash                                                                            |
| `oauth_authorization_challenges` | + `redirect_uri`, `expires_at`, `scopes text[]`                                                                                                                                         |
| `oauth_access_tokens`            | + `scopes text[]`                                                                                                                                                                       |
| Migrations                       | 6 → 8 (OAuth 01, OAuth 02a), in the same umzug + `QueryInterface` format, so nothing to rewrite (decision 9). The 02a migration hashes secrets in place; its `down` cannot restore them |
| Repositories                     | `ClientRepository` and `AuthorizationChallengeRepository` already live in `src/repositories/` (OAuth 01); phase 05 ports them instead of renaming                                       |
| Auth structure                   | No Passport; the challenge creation (and its `@ReqTransaction()` use) moved from `AuthorizationController` to `AuthorizationCompletionService` (OAuth 03)                               |
| Passwords and crypto             | Passwords hashed with argon2id (`node:crypto`), bcrypt hashes upgraded on sign-in; `HashEncryptService` uses AES-256-GCM (OAuth 10)                                                     |
| Packages                         | + `@nestjs/throttler`; − the five passport packages                                                                                                                                     |
| CLI                              | + `oauth:client:update` (redirect URIs, `--rotate-secret`), options on `oauth:generate-client`; both use `ClientRepository`                                                             |

## Target packages (checked on npm on 2026-11-24)

| Package                           | Target                    | Notes                                                                                                                                                                                                                                             |
| --------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mikro-orm/core`                 | `^7.2`                    | Node ≥ 22.17 (we run 26)                                                                                                                                                                                                                          |
| `@mikro-orm/postgresql`           | `^7.2`                    | Kysely-based SQL layer (no Knex in v7); pins `pg` 8.23.1                                                                                                                                                                                          |
| `@mikro-orm/decorators`           | `^7.2`                    | Decorators moved out of core in v7; we use the legacy (`experimentalDecorators`) flavour, like Nest                                                                                                                                               |
| `@mikro-orm/nestjs`               | `^7.1`                    | Peer `@nestjs/*` `^11 \|\| ^12`                                                                                                                                                                                                                   |
| `@nestjs/terminus`                | keep `^12`                | Ships `MikroOrmHealthIndicator`                                                                                                                                                                                                                   |
| `umzug`, `sequelize`, `pg-hstore` | **kept, migrations only** | The migration pattern does not change (decision 9). `sequelize` only provides `QueryInterface` / `DataTypes` to migrations and the `SequelizeMeta` storage, through a standalone, model-free instance created by the migrator                     |
| **Removed**                       |                           | `sequelize-typescript`, `@nestjs/sequelize`, `nestjs-sequelize-paginate`, `cls-hooked`, `@types/cls-hooked`                                                                                                                                       |
| **Not used**                      |                           | `@mikro-orm/migrations` (umzug stays), `@mikro-orm/cli` (we keep our own `nest-commander` commands), `@mikro-orm/reflection` (ts-morph reads TS sources; we run compiled `dist/`), `@nestjs-cls/transactional` (MikroORM's own context covers it) |

## Phases

Each phase leaves the app building, booting and passing tests, so each can be its own commit.
Sequelize and MikroORM **run side by side** from phase 02 until phase 09 removes Sequelize.

| #   | Phase                                                                              | Depends on                     | Status       |
| --- | ---------------------------------------------------------------------------------- | ------------------------------ | ------------ |
| 01  | [Baseline and go/no-go spike](./01-baseline-and-spike.md)                          | –                              | ✅ done (GO) |
| 02  | [MikroORM setup next to Sequelize](./02-mikro-orm-setup.md)                        | 01 (GO), OAuth 01, 02a, 10, 03 | ✅           |
| 03  | [Entities and schema parity](./03-entities.md)                                     | 02                             | ✅           |
| 04  | [Transactions, after-commit and the e2e harness](./04-transactions-and-testing.md) | 03                             | ✅           |
| 05  | [Repositories and call sites](./05-repositories.md)                                | 04                             | ✅           |
| 06  | [Pagination and query helpers](./06-pagination-and-query-helpers.md)               | 05                             | ✅           |
| 07  | [Entity events](./07-entity-events.md)                                             | 05                             | ✅           |
| 08  | [Database CLI next to the unchanged migrations](./08-migrations-and-cli.md)        | 03                             | ✅           |
| 09  | [Remove Sequelize](./09-remove-sequelize.md)                                       | 05–08                          | ✅           |
| 10  | [AGENTS.md, CI and final verification](./10-docs-ci-verification.md)               | all                            | ✅           |
| 11  | [Migrations on MikroORM's migrator (Kysely builder)](./11-mikro-orm-migrator.md)   | 10                             | ✅           |

Phases 06, 07 and 08 are independent of each other.

## Decisions

1. **MikroORM 7 with PostgreSQL**, configured through `@mikro-orm/nestjs`.
2. **Implicit transactions stay.** MikroORM's request context and transaction context
   (`AsyncLocalStorage`) replace cls-hooked. `em.transactional()` nests as savepoints.
   Repositories never take a `transaction` argument; **`@ReqTransaction()`, `req.scopeTransaction`
   and the `transaction` parameter of `registerEventCallBacks` are removed** (no shims, as in the
   upgrade plan).
3. **Our own request-context middleware** (`registerRequestContext: false`). It reuses a context
   that already exists (the e2e test transaction) and forks a new one otherwise. Global
   EntityManager use stays **forbidden** (`allowGlobalContext: false`), so a missing context fails
   loudly. CLI commands, listeners and cluster handlers open one explicitly.
4. **The Unit of Work replaces active record.** Services and repositories change entities and never
   save them. The transaction scope (`TransactionInterceptor` for HTTP, `createManaged` elsewhere)
   flushes and commits. Call `em.flush()` explicitly only to read a generated id early or to catch a
   constraint error locally.
5. **Our own after-commit queue** in `TransactionProviderService`, not MikroORM's
   `afterTransactionCommit`. A callback runs when the managed scope that registered it commits, and
   is dropped if that scope rolls back. This keeps today's behaviour, including in tests, where the
   request scope is a savepoint inside the test transaction.
6. **Entities:**
   - legacy decorators from `@mikro-orm/decorators/legacy` and an explicit `type` on every property;
   - `Ref<T>` / `Rel<T>` for relations, which avoids ESM circular-import metadata problems;
   - classes named `*Entity` under `src/databases/entities/`, listed explicitly;
   - **scalar properties keep their snake_case names**, so DB columns, Twig views and API output stay
     the same;
   - relations replace `*_id` scalars (`token.client.id` reads the FK without loading the client).
7. **Repositories are plain injectables** extending a small `BaseRepository<T>` around the
   `EntityManager`, not MikroORM `EntityRepository` subclasses. AGENTS.md allows a repository to own
   several related entities, which a per-entity `EntityRepository` cannot. The four legacy
   `*RepoService` classes are renamed and moved to `src/repositories/` (AGENTS.md: rename when
   touched).
8. **The pagination response shape stays byte-for-byte** (`PaginationResource`). A small
   `paginate()` in `BaseRepository` replaces `nestjs-sequelize-paginate` and
   `PaginateOverwriteModule`.
9. **Superseded on 2026-12-05 by [phase 11](./11-mikro-orm-migrator.md)**: migrations moved to MikroORM's migrator with Kysely's schema builder (still hand-written). Original decision: **The migration pattern does not change.** The six existing migrations, the
   `export default { up, down }` format with `QueryInterface`, the umzug runner, the `SequelizeMeta`
   table, the stub and every migration command stay as they are:
   - the migrator builds its own **standalone, model-free `Sequelize` instance** from the same
     database config, used only by the migration commands;
   - the app itself (HTTP, repositories, tests) never touches Sequelize;
   - projects built on the template need no migration-table changeover.

   The only addition is a read-only `migration:check`. It uses MikroORM's schema diff and fails CI
   when the entities no longer match what the migrations build.

10. **Environment variable names stay the same.** Only the config loader and its types change.

## Main risks

| Risk                                                                                                                                                                                                              | Mitigation                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **E2E isolation.** Factories plus supertest requests must all run inside one rolled-back test transaction, with route transactions as savepoints                                                                  | Phase 01 gate. Our own context middleware (decision 3). Port `test/transaction/transaction.e2e-spec.ts` first with its assertions unchanged                             |
| **A nested transaction can lose the parent's unflushed changes** (found in the spike, S3): the nested fork flushes them inside its savepoint, and a rollback discards them while the parent thinks they are saved | `createManaged` flushes the current scope before nesting (phase 04). The spike's nested-failure e2e test is kept as a regression test                                   |
| **Flush saves every dirty managed entity**, not just the one you meant (Sequelize ignores `set()` without `save()`)                                                                                               | Display-only values become `persist: false` / `@Formula`. Review every `set`/`setAttributes` call site in phase 05. AGENTS.md rule                                      |
| **Errors show up at flush**, not where the change was made (unique constraint, FK)                                                                                                                                | Flush explicitly inside `try` where a constraint error is handled. Covered by e2e                                                                                       |
| Global-context errors in CLI, listeners, cluster IPC, tinker                                                                                                                                                      | `@EnsureRequestContext()` / `RequestContext.create()` at each non-HTTP entry. Boot the cluster and run every CLI command in phase 10                                    |
| ESM + decorator metadata + circular entity imports (TDZ `ReferenceError`)                                                                                                                                         | Thunks (`() => X`) plus `Ref<>`/`Rel<>` types. Boot gate in phase 03                                                                                                    |
| `pg` copies: `@mikro-orm/postgresql` pins `pg` 8.23.1. The global INT8 parser (`registerPgTypeParsers`) only applies to the copy it was registered on                                                             | `npm ls pg` must show one deduped copy. Also map bigint ids with `BigIntType('number')` in entities, so the result no longer depends on the global parser               |
| Behaviour hidden in `toJSON()` (password removal)                                                                                                                                                                 | `@Property({ hidden: true })` + resource `@Expose` lists. Compare against the baseline OpenAPI and e2e                                                                  |
| Bulk native operations (`nativeUpdate` / `nativeDelete` / `insertMany`) skip subscribers                                                                                                                          | Documented. Repositories emit record events themselves for bulk writes (phase 07)                                                                                       |
| Exact v7 API names (`populateWhere`, `raw()` keys, `@Formula` signature, schema diff)                                                                                                                             | Phase 01 confirms each one in the spike before the plan relies on it                                                                                                    |
| `sequelize` stays installed for migrations, so someone may use it in app code again                                                                                                                               | Only the migrator (`src/cli-commands/services/migrator-factory/`) and migration files may import it. Phase 09 adds a grep check for this, and AGENTS.md states the rule |
| Entities and migrations are written separately, so they can drift apart                                                                                                                                           | `migration:check` (MikroORM schema diff against the migrated database) runs in CI                                                                                       |

## Known issues found while writing the plan

| Issue                                                                                                                                                                                                                    | Plan                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Read-replica config defaults the port to **3306** (MySQL) for a PostgreSQL connection (`readWriteClusterSettings`, both `write` and `read`)                                                                              | Fixed in phase 02 (default 5432; a replica's other fields default to the primary's) |
| `PaginationResource.itemCount` is the page size, not the number of items returned                                                                                                                                        | Kept as-is for API compatibility (decision 8); noted for a versioned fix            |
| `RefreshTokenRepoService.consumeToken` deletes the old access token in `Promise.all` alongside the inserts                                                                                                               | Becomes ordered Unit-of-Work changes in phase 05                                    |
| `database:create` runs `CREATE DATABASE` over a connection **to the database it is creating**, so it always fails on a fresh checkout ("database … does not exist", exit 1). AGENTS.md lists it as a fresh-checkout step | Fixed in phase 08 (connects to the `postgres` maintenance database)                 |

## Follow-ups (out of scope)

- Cursor pagination helpers (`findByCursor`) once a real data shape needs them.
- Denormalised "current status" columns and similar patterns for large derived projects.
- Delete `migrate-mikro-orm/` after the merge.
