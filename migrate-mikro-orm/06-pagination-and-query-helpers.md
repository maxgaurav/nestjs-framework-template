# 06 — Pagination and query helpers

**Status: not started.**

Goal: replace `nestjs-sequelize-paginate`, and give projects built on the template the query tools
they kept writing by hand: relation exists, scopes, default scopes, computed columns.

## Pagination (decision 8)

- [ ] `BaseRepository.paginate(where, { page, offset }, options?)` uses `findAndCount` with
      `limit = offset` (page size) and `offset = (page - 1) * offset`, and accepts `populate`,
      `orderBy`, `filters`.
- [ ] It returns **exactly** the current shape: `page`, `nextPage`, `prevPage`, `offset`,
      `totalItems`, `itemCount`, `totalPages`, `items`. Include the links (`nextUrl`, `prevUrl`,
      `firstUrl`, `lastUrl`) only when the current module options enable them. Read the options
      configured in `PaginateOverwriteModule` / `AppModule` and keep their defaults.
- [ ] A `paginateQuery(qb, …)` variant for QueryBuilder-based searches.
- [ ] Delete `src/paginate-overwrite/` and drop `PaginateOverwriteModule` from `AppModule`.
      `PaginationResource` stays unchanged.
- [ ] Unit test the page arithmetic (first, middle, last, empty, out-of-range page). E2E test one
      paginated endpoint; add a probe controller if the app has none.

## Query helpers (`src/databases/query/`)

- [ ] Spike S5 confirmed the SQL: `$some` → `id IN (select … inner join …)`, `$none` →
      `id NOT IN (…)`, and `raw((alias) => …, params)` as a condition-only key (`[raw(...)]: []`)
      is parameterized.
- [ ] **`whereExists(fromSql, params)`**: a raw-key fragment using the alias callback. It produces
      `EXISTS (SELECT 1 FROM … WHERE … = <alias>.id …)` with bound parameters. Use it for negative
      filters (`NOT EXISTS`), correlated conditions, and hot search queries.
- [ ] **Convention: scopes are functions** returning `FilterQuery<T>`, defined on the repository and
      combined with `$and`. Simple relation filters use `$some` / `$none` / `$every`.
- [ ] **Default scopes**: one `@Filter({ name, cond, default: true })` example (e.g. soft delete) and
      how to turn it off per query (`filters: { name: false }`).
- [ ] **Populate presets**: a `const` list per repository (the `withAdminInfo`-style "default
      relations"), passed as `populate`, with `populateWhere` for filtered children.
- [ ] **Computed columns**: a lazy `@Formula` example (`withCount` / `withExists` style) and a note
      on when to denormalise instead (correlated subqueries on hot lists).
- [ ] Unit test the SQL `whereExists` generates (alias, parameters, no interpolation). E2E test a
      probe query using `$some`, `$none` and `whereExists` against real data.

## Check

- Pagination output for the baseline endpoints matches `baseline-openapi.json` and the existing e2e
  assertions.
- The `nestjs-sequelize-paginate` import is gone.
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e` are clean.

## Outcome

_Not run yet._
