# 06 — MFA and passkeys on the authorization page

**Status: not started.** Runs **after** the MikroORM migration (README, order).

Goal: users can protect their account with an authenticator app (TOTP + recovery codes) and sign in
with passkeys. Both run on the authorization page, so every client gets them. Clients can require
MFA (admin).

`@nestjs/authentication` provides the hard parts: `MfaService` (TOTP with replay protection,
lockout, encrypted secrets, recovery codes) and `PasskeyService` (WebAuthn checks). We use them only
as checkers: `verifyTotp(userId, code)` and `verifyAuthentication(response)` return a result without
creating the package's own session.

## Tasks

- [ ] **Spike first** (the package is new, 1.0.0 on 2026-12-04): install `@nestjs/authentication`,
      configure `AuthenticationModule.forRootAsync({ globalGuard: false, … })` with only `mfa` and
      `passkey`, and confirm in a throwaway test that `MfaService.enroll/confirm/verifyTotp` and
      `PasskeyService.authenticationOptions/verifyAuthentication` work without its guard or
      session. Record the result in the Outcome. **Stop if they do not.**
- [ ] **Config** (`src/environment/configs/`): MFA encryption key (`requiredEnv('MFA_ENCRYPTION_KEY')`,
      not `APP_SECRET`), issuer name, passkey `rpId` / origin (the auth server's host). Add the key
      to `.env.example` and a CLI way to generate it (extend `app:generate-secret` or a new
      command).
- [ ] **Storage:** migrations (umzug `QueryInterface` format), MikroORM entities and repositories for TOTP secrets, recovery codes, MFA
      failures, passkeys and passkey challenges. Store adapters (`MfaStore`, `PasskeyStore`)
      register with `AuthenticationStorage` and only call repositories. User ids are strings in the
      package and numbers here: convert at the adapter.
- [ ] **MFA step on the authorization page:** after any sign-in method resolves a user, if the user
      has MFA, or the client has `require_mfa`, keep the user as "pending" in the session and show
      `GET /oauth/authorization/mfa` (Twig view: code or recovery code). On success call
      `AuthorizationCompletionService.complete`. A client with `require_mfa` and a user without MFA
      → the page asks them to set it up first.
- [ ] **Client column:** `oauth_clients.require_mfa boolean NOT NULL DEFAULT false`; CLI option.
- [ ] **Passkey sign-in:** a "Sign in with a passkey" button on the login page; a small script calls
      `navigator.credentials.get()` with options from `GET /oauth/authorization/passkey/options`,
      posts the result to `POST /oauth/authorization/passkey`; the guard resolves the user with
      `verifyAuthentication`, then the MFA step and completion as above. Decide and document whether
      a user-verified passkey skips the MFA step (recommendation: yes, it is already two factors;
      the package itself does not skip it).
- [ ] **Account API** (bearer, RESTful, DTOs with Swagger, resources, per AGENTS.md):
      `POST /api/v1/me/mfa` (enroll: secret + `otpauth://` URI), `POST /api/v1/me/mfa/confirm`,
      `DELETE /api/v1/me/mfa` (needs a current code), `POST /api/v1/me/mfa/recovery-codes`
      (regenerate, needs a current code), `GET/POST/DELETE /api/v1/me/passkeys`.
- [ ] **Password grant (deprecated):** refuse it for users with MFA (`invalid_grant`), so the
      deprecated path cannot bypass MFA. This restricts the grant; it does not extend it.
- [ ] **AGENTS.md:** the package is used only through `MfaService` / `PasskeyService` and our store
      adapters; never enable its global guard.

## Tests (e2e)

- [ ] Enroll, confirm, then the authorization flow asks for a code; a wrong code is refused; a
      recovery code works once.
- [ ] Lockout after repeated wrong codes.
- [ ] A `require_mfa` client with a user without MFA cannot get a code.
- [ ] Passkey sign-in completes the flow (use a test authenticator helper or recorded fixtures).
- [ ] The password grant is refused for a user with MFA.
- [ ] Disabling MFA without a current code is refused.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.
- Boot fails clearly without `MFA_ENCRYPTION_KEY`.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/06-mfa-and-passkeys.md, and follow
AGENTS.md. Phase 03 and the MikroORM migration are done. Start with the spike: install @nestjs/authentication, configure it with
globalGuard: false and only mfa and passkey, and prove MfaService and PasskeyService work as plain
checkers without its guard or session; write the result in the Outcome and stop if they do not.
Then implement the phase as written: config, MikroORM storage behind store adapters that only call
repositories, the MFA step and passkey sign-in on the authorization page (both ending in
AuthorizationCompletionService), the require_mfa client flag, the account API endpoints, and
refusing the deprecated password grant for users with MFA. Add the listed e2e tests. Run build,
typecheck, lint, unit and e2e tests. Tick the checkboxes, write the Outcome section, and stop
without committing. If a task turns out wrong or impossible, stop and explain instead of
improvising.
```

## Outcome

_Not run yet._
