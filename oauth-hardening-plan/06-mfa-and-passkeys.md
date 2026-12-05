# 06 — MFA and passkeys on the authorization page

**Status: done** (see Outcome). Runs **after** the MikroORM migration (README, order).

Goal: users can protect their account with an authenticator app (TOTP + recovery codes) and sign in
with passkeys. Both run on the authorization page, so every client gets them. Clients can require
MFA (admin).

`@nestjs/authentication` provides the hard parts: `MfaService` (TOTP with replay protection,
lockout, encrypted secrets, recovery codes) and `PasskeyService` (WebAuthn checks). We use them only
as checkers: `verifyTotp(userId, code)` and `verifyAuthentication(response)` return a result without
creating the package's own session.

## Tasks

- [x] **Spike first** (the package is new, 1.0.0 on 2026-12-04): install `@nestjs/authentication`,
      configure `AuthenticationModule.forRootAsync({ globalGuard: false, … })` with only `mfa` and
      `passkey`, and confirm in a throwaway test that `MfaService.enroll/confirm/verifyTotp` and
      `PasskeyService.authenticationOptions/verifyAuthentication` work without its guard or
      session. Record the result in the Outcome. **Stop if they do not.**
- [x] **Config** (`src/environment/configs/`): MFA encryption key (`requiredEnv('MFA_ENCRYPTION_KEY')`,
      not `APP_SECRET`), issuer name, passkey `rpId` / origin (the auth server's host). Add the key
      to `.env.example` and a CLI way to generate it (extend `app:generate-secret` or a new
      command).
- [x] **Storage:** migrations (umzug `QueryInterface` format), MikroORM entities and repositories for TOTP secrets, recovery codes, MFA
      failures, passkeys and passkey challenges. Store adapters (`MfaStore`, `PasskeyStore`)
      register with `AuthenticationStorage` and only call repositories. User ids are strings in the
      package and numbers here: convert at the adapter.
- [x] **MFA step on the authorization page:** after any sign-in method resolves a user, if the user
      has MFA, or the client has `require_mfa`, keep the user as "pending" in the session and show
      `GET /oauth/authorization/mfa` (Twig view: code or recovery code). On success call
      `AuthorizationCompletionService.complete`. A client with `require_mfa` and a user without MFA
      → the page asks them to set it up first.
- [x] **Client column:** `oauth_clients.require_mfa boolean NOT NULL DEFAULT false`; CLI option.
- [x] **Passkey sign-in:** a "Sign in with a passkey" button on the login page; a small script calls
      `navigator.credentials.get()` with options from `GET /oauth/authorization/passkey/options`,
      posts the result to `POST /oauth/authorization/passkey`; the guard resolves the user with
      `verifyAuthentication`, then the MFA step and completion as above. Decide and document whether
      a user-verified passkey skips the MFA step (recommendation: yes, it is already two factors;
      the package itself does not skip it).
- [x] **Account API** (bearer, RESTful, DTOs with Swagger, resources, per AGENTS.md):
      `POST /api/v1/me/mfa` (enroll: secret + `otpauth://` URI), `POST /api/v1/me/mfa/confirm`,
      `DELETE /api/v1/me/mfa` (needs a current code), `POST /api/v1/me/mfa/recovery-codes`
      (regenerate, needs a current code), `GET/POST/DELETE /api/v1/me/passkeys`.
- [x] **Password grant (deprecated):** refuse it for users with MFA (`invalid_grant`), so the
      deprecated path cannot bypass MFA. This restricts the grant; it does not extend it.
- [x] **AGENTS.md:** the package is used only through `MfaService` / `PasskeyService` and our store
      adapters; never enable its global guard.

## Tests (e2e)

- [x] Enroll, confirm, then the authorization flow asks for a code; a wrong code is refused; a
      recovery code works once.
- [x] Lockout after repeated wrong codes.
- [x] A `require_mfa` client with a user without MFA cannot get a code.
- [x] Passkey sign-in completes the flow (use a test authenticator helper or recorded fixtures).
- [x] The password grant is refused for a user with MFA.
- [x] Disabling MFA without a current code is refused.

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

Done, under the new-project rule (no compatibility paths: the login handler and
`AuthorizationRedirector` changed shape outright).

- **Spike** (`@nestjs/authentication` 1.0.0, a throwaway test, then removed): with
  `globalGuard: false` and only `mfa` and `passkey`, `MfaService.enroll/confirm/verifyTotp`
  (replay protection, recovery codes, lockout) and
  `PasskeyService.registrationOptions/verifyRegistration/authenticationOptions/verifyAuthentication`
  work as plain checkers, without its guard or sessions. Findings that shaped the rest:
  - the module always registers a global `APP_INTERCEPTOR` (`AuthenticationScopeInterceptor`)
    that runs each handler in an AsyncLocalStorage scope and maps its own errors; harmless for
    other routes;
  - passkey challenges are bound to the browser by a `__Host-passkey_tx` cookie set on the
    response, which needs that scope: options and verification run **in handlers**, not in a
    guard (the plan said "the guard resolves the user");
  - in production it demands a store for every contract its features use, `sessions` included;
  - its contract suite (`@nestjs/authentication/testing`) uses random UUIDs as user ids, which
    our foreign keys to `users` refuse, so it cannot run against our stores.
- **Config:** `src/environment/configs/mfa.ts` (`MfaConfig`, `PasskeyConfig`):
  `MFA_ENCRYPTION_KEY` (`requiredEnv`, boot fails with its name), `MFA_PREVIOUS_ENCRYPTION_KEYS`,
  `MFA_ISSUER`, `PASSKEY_RP_ID` / `PASSKEY_RP_NAME` / `PASSKEY_ORIGINS` (default: the host and
  origin of `APP_URL`; `userVerification: 'required'`). The key is generated by
  `app:generate-secret --mfa`; `--mfa --force` rotates it and moves the old key to
  `MFA_PREVIOUS_ENCRYPTION_KEYS` (secrets move to the new key at their next code). CI and
  `test/e2e-env.ts` set a fixed key.
- **Storage:** six migrations, one per table (MikroORM's migrator with Kysely, not the umzug
  format the plan named): `user_totp_secrets` (keyed by user), `user_recovery_codes`,
  `user_mfa_failures`, `user_passkeys`, `passkey_challenges`, and `oauth_clients.require_mfa`.
  Entities under `src/databases/entities/account/`; `migration:check` is clean, and the new
  migrations were rolled back and run again on the dev database.
  - `MfaRepository` and `PasskeyRepository` write with **single SQL statements run at once**
    (`em.getKysely({ type: 'write' })`, joined to the context transaction when there is one): an
    upsert that keeps `GREATEST(last_used_step)`, a conditional step claim, one-statement
    recovery code replacement, delete-to-consume, `DELETE … RETURNING` for challenges, a counter
    that only moves forward. Challenges are capped (10 000) and expired ones dropped on insert.
  - Adapters `DatabaseMfaStore` / `DatabasePasskeyStore` only call them and convert user ids
    (`toPackageUserId` / `fromPackageUserId`). `UnusedSessionStore` satisfies the production
    check and fails every call. Its boot warning "no credential provider is registered" stays
    (silencing it would need a fake provider); README and AGENTS.md call it expected.
- **Authorization page:**
  - every first factor ends in `AuthorizationSignInService.signedIn`: the MFA step when the user
    has an authenticator or the client `require_mfa`, else the code (`issueCode`, its own managed
    transaction). Handlers return an `AuthorizationOutcome`; `AuthorizationRedirector` and
    `MapUserToSessionInterceptor` act on it. The login handler lost `TransactionInterceptor`.
  - `/oauth/authorization/mfa` (`PendingMfaGuard`, 10 minutes): a code or a recovery code; a
    `require_mfa` user without an authenticator sets one up on the page (the `otpauth://` link
    and key, kept in the session across reloads; no QR code, which would need a dependency),
    then sees the recovery codes once and continues. These routes have **no
    `TransactionInterceptor`**, so a refused code's failure stays recorded (tested: five
    failures persist, then a right code is refused).
  - Passkeys: a "Sign in with a passkey" button (`public/js/passkey-sign-in.js`, no inline
    script under the CSP), `GET /oauth/authorization/passkey/options`,
    `POST /oauth/authorization/passkey`. **Decision: a user-verified passkey skips the MFA step**
    and also satisfies `require_mfa` (it is two factors; the package itself does not skip it).
  - A step reached without the ones before it throws `SignInExpiredError` → the error page
    (401), not the web login redirect.
- **Client flag:** `require_mfa`; `oauth:generate-client --require-mfa`,
  `oauth:client:update --require-mfa on|off`.
- **Account API** (`AccountModule`, bearer, DTOs with Swagger, resources):
  `GET /api/v1/me/mfa` (status, added), `POST /me/mfa` (409 while on), `POST /me/mfa/confirm`
  (returns the first recovery codes), `POST /me/mfa/recovery-codes` and `DELETE /me/mfa` (both
  need a current code), `GET /me/passkeys`, `POST /me/passkeys/options` (added: registration is
  two calls), `POST /me/passkeys`, `DELETE /me/passkeys/:passkeyId`.
  - **Added rule:** with MFA on, adding a passkey needs a current code, so a token issued before
    MFA was turned on cannot add a way around it.
  - `DELETE /me/passkeys/:passkeyId` uses `PasskeyService.removePasskey` (scoped to the user,
    404 for another user's) instead of a map-to-param pipe, which could not scope to the user.
  - No `TransactionInterceptor` on these routes, for the same lockout reason.
- **Password grant:** refused with `invalid_grant` for users with MFA and for `require_mfa`
  clients.
- **Also fixed:** a failed boot printed nothing (phase 05 commit).
- **Tests:**
  - `test/auth/mfa-and-passkeys.e2e-spec.ts` (10): code after the password (wrong code
    refused, error shown), recovery code once, lockout, `require_mfa` setup on the page (no way
    around it), MFA step only after a first factor, passkey sign-in skipping MFA (and refused
    without the browser's challenge cookie), the password grant refusals, and the account API
    (enroll/confirm/409, code needed to turn off or regenerate, passkeys register/list/remove
    with the MFA rule and another user's 404).
  - `test/auth/authentication-stores.e2e-spec.ts` (5): the stores' atomic guarantees.
  - The CLI flag in `oauth-client.e2e-spec.ts`, with a fix to the update service's "nothing to
    change" check.
  - Unit specs for the options factory, the user id conversion, the redirector and the MFA key
    rotation.
  - Test helpers: `test/helpers/totp.ts` (RFC 6238) and `test/helpers/virtual-authenticator.ts`
    (ES256, attestation `none`, a minimal CBOR encoder).
- **Checks:**
  - build, typecheck, lint, unit (394), e2e (169);
  - a production-mode boot with the stores registered;
  - a boot without `MFA_ENCRYPTION_KEY` failing with its name;
  - the passkey script served under `script-src 'self'`.
- **Not done:** a manual check of the passkey button in a real browser (the e2e tests use the
  virtual authenticator).
- **Observation, not changed:** helmet's `form-action 'self'` may also restrict the redirect that
  follows a form post in some browsers, and the authorization page posts and then redirects to
  the client. This predates this phase; check it in a real browser.
