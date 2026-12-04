# 05 — Repositories and call sites

**Status: not started.**

Goal: every database call goes through a MikroORM-backed repository in `src/repositories/`. After
this phase nothing reads or writes through Sequelize; it is only still installed.

## `BaseRepository<T>` (decision 7)

`src/repositories/base/base.repository.ts`, an abstract class taking the context `EntityManager` and
the entity class:

| Method | Notes |
| ------ | ----- |
| `findOrFail(id, options?)` | `em.findOneOrFail`. The error maps to 404 (see below) |
| `find(id)` → `T \| null` | |
| `findOneBy(where, options?)` / `findBy(where, options?)` | Typed `FilterQuery<T>` |
| `exists(where)` → `boolean` | Selects only the PK, `limit 1` |
| `create(data)` | `em.create`. Managed; inserted at flush |
| `remove(entity)` | `em.remove` |
| `flush()` | For the two allowed cases only (decision 4) |
| `paginate(...)` | Phase 06 |

## Tasks

- [ ] `BaseRepository<T>`.
- [ ] **Rename and port** the legacy services (AGENTS.md: rename when touched), folder-per-class
      under `src/repositories/`:

  | From | To |
  | ---- | -- |
  | `auth/services/oauth/client-repo/client-repo.service.ts` | `repositories/client/client.repository.ts` (`ClientRepository`) |
  | `auth/services/oauth/access-token-repo/…` | `repositories/access-token/access-token.repository.ts` |
  | `auth/services/oauth/refresh-token-repo/…` | `repositories/refresh-token/refresh-token.repository.ts` |
  | `auth/services/authorization-challenge-repo/…` | `repositories/authorization-challenge/authorization-challenge.repository.ts` |
  | `repositories/user/user.repository.ts` | same path, ported |

  `ClientRepository` and `AuthorizationChallengeRepository` are already at their target paths (OAuth
  phase 01): port them, do not move them again.

  Register all of them in `RepositoriesModule` and **export** them. Remove them from `AuthModule`
  providers.
- [ ] **Non-persistence logic leaves the repositories**: `createBearerToken` (JWT signing) and
      `compareChallengeAndVerifier` (PKCE hashing) move to auth services. Repositories own
      persistence only.
- [ ] **Remove every `transaction?: Transaction` parameter** from repositories and their callers
      (grant types, controllers, `AuthService`, validators, `generate-client` command).
- [ ] **Relation access**: replace `$get('user')` / `$get('accessToken')` / `$get('client')`
      (`MapUserToSessionInterceptor`, `RefreshTokenGrantType`, `consumeToken`) with `Ref.load()` or
      `populate`. Replace `accessToken.client_id` comparisons with `accessToken.client.id`.
- [ ] **Unit of Work rewrites**:
  - [ ] `consumeToken`: create the new tokens and `em.remove(oldAccessToken)` in order, one flush at
        scope end (no `Promise.all`);
  - [ ] `consumeCode`: still inside its own `createManaged` (savepoint when nested), `findOne` with
        `populate: ['user', 'client']`, then `em.remove`;
  - [ ] `ClientRepository.revoke`: set `is_revoked = true`, no save;
  - [ ] review every former `setAttributes(…).save()`, and every place a model was changed for display
        only, against the "flush saves everything dirty" rule.
- [ ] **Not found**: `notFoundPipe` maps MikroORM's `NotFoundError` (instead of `EmptyResultError`)
      to `NotFoundException('Record not found')`. Update `NotFoundConverterInterceptor` and `WebGuard`
      callers if they change.
- [ ] **Validators** (`ClientIdExistsValidator`) use `ClientRepository.exists`.
- [ ] **Factories** (`test/factories/*.ts`) create through repositories / `em.create` and flush
      inside the test context. Drop the `transaction` parameter.
- [ ] **E2E specs** that query models directly (`oauth-token.e2e-spec.ts`, `transaction.e2e-spec.ts`)
      query through repositories or the context EntityManager.
- [ ] **Unit specs** that only mock Sequelize models to test repository delegation are **deleted**,
      per AGENTS.md ("no unit tests for repository delegation"). E2E specs keep the behaviour
      covered. Specs with real logic (PKCE comparison, expiry helpers) move with that logic. List
      every deleted spec and the e2e spec covering it in the Outcome.

## Check

- `grep -rE "from '(sequelize|sequelize-typescript|@nestjs/sequelize)'" src test` matches only the
  files phase 09 deletes (models, model bootstrap, the Sequelize namespace, the paginate module, the
  old migrator, health).
- All e2e specs pass: password, authorization-code, PKCE and refresh flows, sessions, uploads, mail,
  transactions.
- `npm run typecheck`, `npm run lint`, `npm test` are clean.

## Outcome

_Not run yet._
