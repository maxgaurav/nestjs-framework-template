# Baseline (`feature/oauth-hardening` @ `b09ec3a`, refreshed 2026-12-04, Node 26.13.1)

Refreshed in phase 02, after the OAuth stage (OAuth phases 01, 02a, 10, 03). The branch holds
`feature/migrate-mikro-orm` plus the OAuth stage; both go to `master` together.

| Check | Result |
| ----- | ------ |
| `npm run build` (tsgo) | ✅ 0.4 s |
| `npm run typecheck` (TS 7) | ✅ 0 errors, 0.5 s |
| `npm run lint` (oxlint + Prettier) | ✅ 1.8 s |
| `npm test` | ✅ 79 files, 341 tests, 5.2 s |
| `npm run test:e2e` | ✅ 12 files, 96 tests, 12.7 s |
| `route:list` | ✅ 9 routes, unchanged → [baseline-routes.txt](./baseline-routes.txt) |
| `GET /health` (`dist/main.js`) | ✅ `{"status":"ok", database-default up}` |
| OpenAPI | [baseline-openapi.json](./baseline-openapi.json): the token request documents `redirect_url` / `redirect_uri`, the deprecated `password` grant fields, and every `string \| null` field as `string` (they were `object`; fixed while refreshing) |
| `migration:status` (dev database) | ✅ 8 up, 0 pending |
| Schema after `migration:run` on a fresh database | [baseline-schema.sql](./baseline-schema.sql): the OAuth columns (`redirect_uris`, `is_public`, `scopes`, nullable `secret` varchar(128); `redirect_uri`, `expires_at`, `scopes` on codes; `scopes` on access tokens) |
| `database:create` on a fresh database | ❌ still broken (fixed in phase 08). The scratch database was created with `psql` |

## Before the OAuth stage

### `master` @ `a222dde`, 2026-11-24

| Check | Result |
| ----- | ------ |
| `npm run build` (tsgo) | ✅ 0.5 s |
| `npm run typecheck` (TS 7) | ✅ 0 errors, 0.4 s |
| `npm run lint` (oxlint + Prettier) | ✅ 1.8 s |
| `npm test` | ✅ 75 files, 277 tests, 3.8 s |
| `npm run test:e2e` | ✅ 10 files, 56 tests, 10.9 s |
| `route:list` | ✅ 9 routes → [baseline-routes.txt](./baseline-routes.txt) |
| `GET /health` (`dist/main.js`) | ✅ `{"status":"ok", database-default up}` |
| OpenAPI | [baseline-openapi.json](./baseline-openapi.json) |
| `migration:status` (dev database) | ✅ 6 up, 0 pending |
| Schema after `migration:run` on a fresh database | [baseline-schema.sql](./baseline-schema.sql) (`pg_dump --schema-only --no-owner --no-privileges`, comments and `SET` lines stripped) |
| `database:create` on a fresh database | ❌ exit 1, `database "…" does not exist`: it connects to the database it is creating. Known issue, fixed in phase 08. The scratch database for the schema dump was created with `psql` |

PostgreSQL runs in Docker (`laradock-postgres-postgis-1`, port 5432).
