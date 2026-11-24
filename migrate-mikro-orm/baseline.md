# Baseline (`master` @ `a222dde`, 2026-11-24, Node 26.13.1)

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
