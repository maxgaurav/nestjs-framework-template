# 06 — Pagination and query helpers

**Status: done.**

Goal: replace `nestjs-sequelize-paginate`, and give projects built on the template the query tools
they kept writing by hand: relation exists, scopes, default scopes, computed columns.

## Pagination (decision 8)

- [x] `BaseRepository.paginate(where, { page, offset }, options?)` uses `findAndCount` with
      `limit = offset` (page size) and `offset = (page - 1) * offset`, and accepts `populate`,
      `orderBy`, `filters`.
- [x] It returns **exactly** the current shape: `page`, `nextPage`, `prevPage`, `offset`,
      `totalItems`, `itemCount`, `totalPages`, `items`. Include the links (`nextUrl`, `prevUrl`,
      `firstUrl`, `lastUrl`) only when the current module options enable them. Read the options
      configured in `PaginateOverwriteModule` / `AppModule` and keep their defaults.
- [x] A `paginateQuery(qb, …)` variant for QueryBuilder-based searches.
- [x] Delete `src/paginate-overwrite/` and drop `PaginateOverwriteModule` from `AppModule`.
      `PaginationResource` stays unchanged.
- [x] Unit test the page arithmetic (first, middle, last, empty, out-of-range page). E2E test one
      paginated endpoint; add a probe controller if the app has none.

## Query helpers (`src/databases/query/`)

- [x] Spike S5 confirmed the SQL: `$some` → `id IN (select … inner join …)`, `$none` →
      `id NOT IN (…)`, and `raw((alias) => …, params)` as a condition-only key (`[raw(...)]: []`)
      is parameterized.
- [x] **`whereExists(fromSql, params)`**: a raw-key fragment using the alias callback. It produces
      `EXISTS (SELECT 1 FROM … WHERE … = <alias>.id …)` with bound parameters. Use it for negative
      filters (`NOT EXISTS`), correlated conditions, and hot search queries.
- [x] **Convention: scopes are functions** returning `FilterQuery<T>`, defined on the repository and
      combined with `$and`. Simple relation filters use `$some` / `$none` / `$every`.
- [x] **Default scopes**: one `@Filter({ name, cond, default: true })` example (e.g. soft delete) and
      how to turn it off per query (`filters: { name: false }`).
- [x] **Populate presets**: a `const` list per repository (the `withAdminInfo`-style "default
      relations"), passed as `populate`, with `populateWhere` for filtered children.
- [x] **Computed columns**: a lazy `@Formula` example (`withCount` / `withExists` style) and a note
      on when to denormalise instead (correlated subqueries on hot lists).
- [x] Unit test the SQL `whereExists` generates (alias, parameters, no interpolation). E2E test a
      probe query using `$some`, `$none` and `whereExists` against real data.

## Check

- Pagination output for the baseline endpoints matches `baseline-openapi.json` and the existing e2e
  assertions.
- The `nestjs-sequelize-paginate` import is gone.
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e` are clean.

## Outcome

Run 2026-12-04 on `feature/oauth-hardening`, committed.

**Pagination**

- `src/databases/query/pagination.ts`: `PageRequest` (`page`, `offset` = page size), `Page<T>`,
  `pageWindow()` (limit/offset; refuses a page below 1 or a size below 1) and `toPage()`.
- `BaseRepository.paginate(where, request, options)` (`findAndCount`; `populate`, `orderBy`,
  `filters` pass through) and `paginateQuery(qb, request)` for QueryBuilder searches.
- `PaginationQueryDto` (`src/common/dtos/`): `page` (default 1) and `offset` (default 10, at most
  `MAX_PAGE_SIZE` = 100), validated and documented for Swagger. An index's query DTO extends it.
- `src/paginate-overwrite/` and `nestjs-sequelize-paginate` are gone. `PaginationResource` is
  unchanged.
- The shape is the one the app produced: `page`, `nextPage`, `prevPage`, `offset`, `totalItems`,
  `itemCount`, `totalPages`, `items`. No endpoint paginated, and `baseline-openapi.json` has no
  paginated schema, so no API contract changes.
- New-project fixes, not carried over:
  - `itemCount` is the number of items on the page (the old service reported the page size);
  - `prevPage` of a page past the end points to the last page (it pointed to `page - 1`);
  - the URL links (`nextUrl`, …) are gone: the module options never enabled them.

**Query helpers** (`src/databases/query/where-exists.ts`)

- `whereExists(from, params)` / `whereNotExists(from, params)`: `from` receives the queried
  table's alias and returns what follows `select 1 from`. The result is a condition-only raw key
  (`RawCondition`) to spread into a `where` object; it works with `em.find` and QueryBuilder
  `where` alike. Values are bound parameters.
- Examples on the real entities, documented on the property:
  - `UserEntity.accessTokens`: an inverse collection (no column) for `$some` / `$none` /
    `$every`;
  - `UserEntity.access_token_count`: a lazy `@Formula`, with a note to keep a counter column
    instead on hot lists;
  - `ClientEntity` `@Filter({ name: 'active' })`: not a default. Its doc comment explains
    `default: true` (default scope) and `filters: { name: false }`. A default filter on a real
    entity would silently change every existing query, so none is added.
- Scopes are repository functions returning a `FilterQuery`, combined with `$and`. Populate
  presets are a `const` list per repository. Both are conventions for AGENTS.md (phase 10); no
  repository needs one yet.
- The schema parity spec still passes: the collection and formula add no columns.

**Tests**

- Unit: page arithmetic (first, middle, last, empty, past the end, invalid requests). The SQL
  `whereExists` builds (alias correlation, bound parameters, a hostile value never in the SQL,
  combined with other conditions); built without a database.
- E2E (`test/databases/query.e2e-spec.ts` + a probe module): a paginated index through
  `PaginationQueryDto` and `UserRepository.paginate` (page 2 of 3, last partial page, defaults,
  422 for invalid parameters). `$some` / `$none`, `whereExists`, the formula (selected, filtered,
  ordered, absent unless asked) and the named filter, all against real rows.
- `npm run build`, `typecheck`, `lint` pass. `npm test`: 338 passed. `npm run test:e2e`: 112 passed.
  `dist/main.js` and `app:command` boot with the new user ↔ access token import cycle.
