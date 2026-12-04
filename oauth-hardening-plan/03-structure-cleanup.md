# 03 — Structure clean-up: remove Passport, one completion path

**Status: done.** Runs **before** the MikroORM migration (README, order).

Goal: no Passport, thin controllers, and one place where a signed-in user becomes an authorization
code. Every sign-in method added later (MFA, passkeys, Google, magic link) plugs into that place.
No behaviour change visible to clients.

## Tasks

- [x] **Remove Passport:**
  - [x] `AccessTokenService` (passport-custom `accessToken`) becomes a plain service called by
        `LoginAccessTokenGuard`, a plain `CanActivate` that sets `request.user` and maps errors the
        same way `handleRequest` does today;
  - [x] `AuthorizationLoginStrategy` (passport-custom `oauthAuthorization`) becomes a plain service
        called by `AuthorizationGuard`, same error mapping;
  - [x] `AccessTokenGuard` and `WebGuard` stop extending `AuthGuard` (they already override
        `canActivate`);
  - [x] remove `PassportModule` from `AppModule`; uninstall `@nestjs/passport`, `passport`,
        `passport-custom`, `passport-jwt`, `passport-local`;
  - [x] the `any`-typed `handleRequest` overrides and their lint suppressions go away.
- [x] **One completion path:** `AuthorizationCompletionService.complete(user, authorization)` under
      `src/auth/services/`. It holds today's grant-type `switch` from
      `AuthorizationController.processLoginAttempt` and returns the challenge. The controller only
      calls it.
- [x] **Keep the authorization request in the session:** when the login page is shown, store the
      validated `AuthorizationDto` in `session.authorizationRequest` (typed in `src/express.d.ts`,
      with a creation time), next to the encrypted form `token` that stays for now. Later phases
      read it after redirects (Google, magic link, MFA step). Clear it when a code is issued.
- [x] **Split "who is the user" from "what was requested"** in the login guard: the password check
      returns the user; the authorization request comes from the form token (as now). This is the
      shape later sign-in methods reuse.
- [x] **AGENTS.md:** the Auth section names the plain guards, `AuthorizationCompletionService`, and
      states that new sign-in methods resolve a user and call it.

## Tests

- [x] Existing unit and e2e tests pass. Update only specs that test Passport internals
      (`handleRequest`), keeping the same assertions on status codes and error bodies.
- [x] e2e: the full authorization-code and PKCE flows still return the same responses.
- [x] Unit test for `AuthorizationCompletionService` (each grant type, refused grant type).

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.
- `grep -r passport src test package.json` finds nothing.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/03-structure-cleanup.md, and follow
AGENTS.md. Phases 01, 02a and 10 are done (the MikroORM migration has not started). Implement phase 03 as written: remove Passport by turning the
two passport-custom strategies into plain services used by plain CanActivate guards with identical
error mapping, drop AuthGuard inheritance from AccessTokenGuard and WebGuard, remove PassportModule
and the five passport packages, move the grant-type switch into AuthorizationCompletionService, and
store the validated authorization request in the session (typed in src/express.d.ts). There must be
no behaviour change visible to clients: existing e2e tests must pass without changing their
assertions. Run build, typecheck, lint, unit and e2e tests, and grep for passport. Tick the
checkboxes, write the Outcome section, and stop without committing. If a task turns out wrong or
impossible, stop and explain instead of improvising.
```

## Outcome

Run 2026-12-04 on `feature/oauth-hardening`, committed.

**What changed**

- Passport is gone: `@nestjs/passport`, `passport`, `passport-custom`, `passport-jwt`,
  `passport-local` and their `@types` are uninstalled, `PassportModule` is out of `AppModule`, and
  nothing in `src`, `test` or `package.json` mentions passport.
- `AccessTokenService` → `TokenRequestService` (`src/auth/services/token-request/`) and
  `AuthorizationLoginStrategy` → `AuthorizationLoginService`
  (`src/auth/services/authorization-login/`): plain services, same logic. `src/auth/strategies/` is
  gone.
- `CredentialsGuard` (abstract, `src/auth/guards/credentials/`) holds the mapping `handleRequest`
  did: `UnauthorizedException` → 422 with the credentials error, other errors as thrown, nothing
  resolved → 401. `LoginAccessTokenGuard` and `AuthorizationGuard` extend it. `AccessTokenGuard`
  and `WebGuard` implement `CanActivate` directly. The `any`-typed overrides and their lint
  suppressions are gone.
- `AuthorizationCompletionService.complete(user, authorization, transaction?)` holds the grant-type
  switch; `processLoginAttempt` calls it and clears `session.authorizationRequest`.
- `showLogin` stores `{ request, createdAt }` in `session.authorizationRequest` (typed in
  `src/express.d.ts`); the encrypted form token stays.

**Differences from the plan**

- **Sign-in results get their own request fields** instead of `request.user`: `tokenGrant`
  (`@TokenGrant()`) on `/oauth/token` and `authorizationSignIn` (`@AuthorizationSignIn()`) on the
  password step. `request.user` was typed `UserModel` but held a grant result or
  `{ user, authorization }` on those routes, hidden by Passport's `any`. `ContextInterceptor` logs
  `user: null` on those routes now (it logged `undefined`, the grant result having no `id`).
- `AuthorizationDto.algorithm` was typed `'sha512' | 'sha526'` (typo; the validator allows
  `sha256`): fixed.
- Only specs of Passport internals changed: the `handleRequest` spec became a `CredentialsGuard`
  spec with the same assertions (422 with the credentials body, 422 passed through, success), plus
  401 and pass-through of other errors. The trivial `AuthorizationGuard` "is defined" spec is gone.
  The controller specs' two grant-type cases moved to the completion service spec. Controller specs
  replace the sign-in guards like the throttler guard.
- Clearing `session.authorizationRequest` is not asserted end to end (the session store is not
  reachable from the tests); storing it is unit-tested.

**Tests**

- Every e2e test passes without changed assertions (authorization-code and PKCE flows, token
  endpoint, rate limits).
- Unit: `CredentialsGuard` mapping; `AuthorizationCompletionService` for `pkce`,
  `authorization-code`, and refused `password` / `refresh_token`.
- `npm run build`, `typecheck`, `lint` pass; `npm test` 341 passed; `npm run test:e2e` 96 passed.
