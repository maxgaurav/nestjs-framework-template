# 05 — Repositories and call sites

**Status: done.**

Goal: every database call goes through a MikroORM-backed repository in `src/repositories/`. After
this phase nothing reads or writes through Sequelize; it is only still installed.

## `BaseRepository<T>` (decision 7)

`src/repositories/base/base.repository.ts`, an abstract class taking the context `EntityManager` and
the entity class:

| Method                                                   | Notes                                                 |
| -------------------------------------------------------- | ----------------------------------------------------- |
| `findOrFail(id, options?)`                               | `em.findOneOrFail`. The error maps to 404 (see below) |
| `find(id)` → `T \| null`                                 |                                                       |
| `findOneBy(where, options?)` / `findBy(where, options?)` | Typed `FilterQuery<T>`                                |
| `exists(where)` → `boolean`                              | Selects only the PK, `limit 1`                        |
| `create(data)`                                           | `em.create`. Managed; inserted at flush               |
| `remove(entity)`                                         | `em.remove`                                           |
| `flush()`                                                | For the two allowed cases only (decision 4)           |
| `paginate(...)`                                          | Phase 06                                              |

## Tasks

- [x] `BaseRepository<T>`.
- [x] **Rename and port** the legacy services (AGENTS.md: rename when touched), folder-per-class
      under `src/repositories/`:

  | From                                                     | To                                                                           |
  | -------------------------------------------------------- | ---------------------------------------------------------------------------- |
  | `auth/services/oauth/client-repo/client-repo.service.ts` | `repositories/client/client.repository.ts` (`ClientRepository`)              |
  | `auth/services/oauth/access-token-repo/…`                | `repositories/access-token/access-token.repository.ts`                       |
  | `auth/services/oauth/refresh-token-repo/…`               | `repositories/refresh-token/refresh-token.repository.ts`                     |
  | `auth/services/authorization-challenge-repo/…`           | `repositories/authorization-challenge/authorization-challenge.repository.ts` |
  | `repositories/user/user.repository.ts`                   | same path, ported                                                            |

  `ClientRepository` and `AuthorizationChallengeRepository` are already at their target paths (OAuth
  phase 01): port them, do not move them again.

  Register all of them in `RepositoriesModule` and **export** them. Remove them from `AuthModule`
  providers.

- [x] **Non-persistence logic leaves the repositories**: `createBearerToken` (JWT signing) and
      `compareChallengeAndVerifier` (PKCE hashing) move to auth services. Repositories own
      persistence only.
- [x] **Remove every `transaction?: Transaction` parameter** from repositories and their callers
      (grant types, controllers, `AuthService`, validators, `generate-client` command).
- [x] **Relation access**: replace `$get('user')` / `$get('accessToken')` / `$get('client')`
      (`MapUserToSessionInterceptor`, `RefreshTokenGrantType`, `consumeToken`) with `Ref.load()` or
      `populate`. Replace `accessToken.client_id` comparisons with `accessToken.client.id`.
- [x] **Unit of Work rewrites**:
  - [x] `consumeToken`: create the new tokens and `em.remove(oldAccessToken)` in order, one flush at
        scope end (no `Promise.all`);
  - [x] `consumeCode`: still inside its own `createManaged` (savepoint when nested), `findOne` with
        `populate: ['user', 'client']`, then `em.remove`;
  - [x] `ClientRepository.revoke`: set `is_revoked = true`, no save;
  - [x] review every former `setAttributes(…).save()`, and every place a model was changed for display
        only, against the "flush saves everything dirty" rule.
- [x] **Not found**: `notFoundPipe` maps MikroORM's `NotFoundError` (instead of `EmptyResultError`)
      to `NotFoundException('Record not found')`. Update `NotFoundConverterInterceptor` and `WebGuard`
      callers if they change.
- [x] **Validators** (`ClientIdExistsValidator`) use `ClientRepository.exists`.
- [x] **Factories** (`test/factories/*.ts`) create through repositories / `em.create` and flush
      inside the test context. Drop the `transaction` parameter.
- [x] **E2E specs** that query models directly (`oauth-token.e2e-spec.ts`, `transaction.e2e-spec.ts`)
      query through repositories or the context EntityManager.
- [x] **Unit specs** that only mock Sequelize models to test repository delegation are **deleted**,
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

Run 2026-12-04 on `feature/oauth-hardening`, committed.

**What changed**

- `BaseRepository<T>` (`src/repositories/base/`): `findOrFail`, `find`, `findOneBy`, `findBy`,
  `exists` (primary key only), `create`, `assign`, `remove`, `flush`, all on the context
  EntityManager.
- Five repositories on MikroORM, registered and exported by `RepositoriesModule`:
  `UserRepository`, `ClientRepository`, `AuthorizationChallengeRepository`, and the renamed
  `AccessTokenRepository` (`src/repositories/access-token/`) and `RefreshTokenRepository`
  (`src/repositories/refresh-token/`). `AuthModule` no longer provides repositories.
- No repository takes a `transaction` or saves: they create, change or remove entities and the
  managed scope flushes. `ClientRepository.create` became `createClient` (it returns the client
  and its plain secret, so it does not override `BaseRepository.create`). `revoke`,
  `rotateSecret`, `updateRegistration` and `updatePassword` only set properties.
- `RefreshTokenRepository.rotate` (was `consumeToken`) creates the new pair and removes the old
  access token in order, with no `Promise.all`; one flush at scope end. The refresh grant loads
  the token with `populate: ['accessToken.client', 'accessToken.user']` instead of `$get`.
- `AuthorizationChallengeRepository.consumeCode` is public. It runs in its own `createManaged`
  (a savepoint inside the request), loads the code with its user and client, and removes it. The
  checks moved to the grant types: the client, the redirect URI and PKCE in
  `ProofKeyExchangeGrantType` / `AuthorizationCodeGrantType`.
- Non-persistence logic left the repositories: `AuthService.createBearerToken` (JWT signing) and
  `pkceVerifierMatches` (`src/auth/helpers/pkce/`).
- `notFoundPipe` maps MikroORM's `NotFoundError` to `NotFoundException('Record not found')`.
  `WebGuard` and `NotFoundConverterInterceptor` are unchanged.
- Types across `src` and `test` use entities (`UserEntity`, …); `request.user` is a `UserEntity`.
- The phase 04 transition is gone: `createManaged` no longer opens a Sequelize transaction, and the
  e2e harness no longer binds cls-hooked.

**Writes outside a request transaction.** Guards run before interceptors, so the bcrypt/argon2
rehash on sign-in (`AuthService.validateForPassword`) runs in its own `createManaged`. CLI
services (`oauth:generate-client`, `oauth:client:update`) do their work in `createManaged`, which
gives them a context (`allowGlobalContext: false`) and commits. Both were checked against a
scratch database through `app:command`. The authorization page, an unregistered redirect (400) and
an unknown code (422) were checked against the built app.

**Ids known before flush.** `ClientEntity` and `AuthorizationChallengeEntity` generate their UUID
in the app (`randomUUID()` initializer); the column keeps its `uuid_generate_v4()` default, so the
schema parity check still passes. The CLI prints the new client id, and the authorization redirect
carries the code id, before the scope flushes, with no explicit flush.

**Validators** (`ClientIdExistsValidator`, `RedirectUriRegisteredValidator`) read through
`ClientRepository.find`, unchanged: they need the grant type and the redirect URIs, not only
existence.

**Tests**

- Factories create through `UserRepository` / `ClientRepository.createClient` and flush. No
  `transaction` parameter.
- E2E specs read through the test transaction's `em` after `em.clear()` (requests share the test's
  EntityManager, so the identity map would otherwise answer with stale instances), and flush
  test-side changes before a request. Raw SQL in a test uses `em.execute()`, which runs in the
  transaction (`em.getConnection().execute()` does not).
- Deleted unit specs (repository delegation or wiring, covered end to end):
  - `access-token-repo.service.spec.ts`, `refresh-token-repo.service.spec.ts`,
    `user.repository.spec.ts` → `test/auth/oauth-token.e2e-spec.ts` (issue, rotate, lifetimes,
    revoked client, active token lookup), `test/auth/authorization-code-flow.e2e-spec.ts`;
  - `authorization-challenge.repository.spec.ts` ("is defined") →
    `test/auth/authorization-code-flow.e2e-spec.ts`;
  - `generate-client.service.spec.ts` ("is defined") → `test/cli/oauth-client.e2e-spec.ts`.
- Rewritten: `client.repository.spec.ts` now tests the secret hashing and constant-time comparison
  only. The grant-type specs test the moved checks (unknown code, other client, other redirect URI,
  revoked client, wrong verifier, client no longer PKCE). `pkce.spec.ts` uses the RFC 7636 example.
- `npm run build`, `typecheck`, `lint` pass. `npm test`: 326 passed (341 before the phase: the
  deleted delegation specs, plus the new logic specs). `npm run test:e2e`: 101 passed.

**Sequelize left** (for phases 06, 08 and 09): the models and model bootstrap, the migrations and
the migrator, `database:create` / `database:drop`, the paginate module, the Sequelize health check,
`SequelizeConfigService` and `registerSequelizeCls()` at the entry points.

AGENTS.md: the obsolete "rename `*RepoService` when touched" line is gone (none are left). The
Models and Repositories sections are rewritten in phase 10.
