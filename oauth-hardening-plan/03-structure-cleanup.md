# 03 — Structure clean-up: remove Passport, one completion path

**Status: not started.** Runs **before** the MikroORM migration (README, order).

Goal: no Passport, thin controllers, and one place where a signed-in user becomes an authorization
code. Every sign-in method added later (MFA, passkeys, Google, magic link) plugs into that place.
No behaviour change visible to clients.

## Tasks

- [ ] **Remove Passport:**
  - [ ] `AccessTokenService` (passport-custom `accessToken`) becomes a plain service called by
        `LoginAccessTokenGuard`, a plain `CanActivate` that sets `request.user` and maps errors the
        same way `handleRequest` does today;
  - [ ] `AuthorizationLoginStrategy` (passport-custom `oauthAuthorization`) becomes a plain service
        called by `AuthorizationGuard`, same error mapping;
  - [ ] `AccessTokenGuard` and `WebGuard` stop extending `AuthGuard` (they already override
        `canActivate`);
  - [ ] remove `PassportModule` from `AppModule`; uninstall `@nestjs/passport`, `passport`,
        `passport-custom`, `passport-jwt`, `passport-local`;
  - [ ] the `any`-typed `handleRequest` overrides and their lint suppressions go away.
- [ ] **One completion path:** `AuthorizationCompletionService.complete(user, authorization)` under
      `src/auth/services/`. It holds today's grant-type `switch` from
      `AuthorizationController.processLoginAttempt` and returns the challenge. The controller only
      calls it.
- [ ] **Keep the authorization request in the session:** when the login page is shown, store the
      validated `AuthorizationDto` in `session.authorizationRequest` (typed in `src/express.d.ts`,
      with a creation time), next to the encrypted form `token` that stays for now. Later phases
      read it after redirects (Google, magic link, MFA step). Clear it when a code is issued.
- [ ] **Split "who is the user" from "what was requested"** in the login guard: the password check
      returns the user; the authorization request comes from the form token (as now). This is the
      shape later sign-in methods reuse.
- [ ] **AGENTS.md:** the Auth section names the plain guards, `AuthorizationCompletionService`, and
      states that new sign-in methods resolve a user and call it.

## Tests

- [ ] Existing unit and e2e tests pass. Update only specs that test Passport internals
      (`handleRequest`), keeping the same assertions on status codes and error bodies.
- [ ] e2e: the full authorization-code and PKCE flows still return the same responses.
- [ ] Unit test for `AuthorizationCompletionService` (each grant type, refused grant type).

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

_Not run yet._
