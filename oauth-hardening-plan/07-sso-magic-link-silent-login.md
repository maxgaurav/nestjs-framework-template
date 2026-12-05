# 07 — Google SSO, magic link, silent login

**Status: SSO parked (2026-12-05, user decision); magic link and silent login done** (see Outcome). Runs **after** the MikroORM migration (README, order).

Goal: "Continue with Google" (and other OpenID Connect providers) and "Email me a sign-in link" on
the authorization page, plus skipping the login form for clients that allow it when the user is
already signed in. Every method ends in the MFA step (phase 06) and
`AuthorizationCompletionService`.

## Tasks

- [ ] **Choose the implementation** and record it in the Outcome:
  - **`@nestjs/authentication`** `OidcService` / `MagicLinkService`: they always finish by signing
    the user into the package's own session (`finish()`, `consume()`), so a bridge route reads that
    session once, signs it out and continues our flow. Needs its `SessionStore`, `OidcStateStore`
    and `MagicLinkStore` adapters.
  - **Our own:** `openid-client` for OIDC (PKCE, `state`, `nonce`, ID-token checks) and a small
    magic-link table + Mailable. No second session system.
  - Recommendation: our own for magic link (small); decide OIDC after a short spike of both.
- [ ] **Identities:** `user_identities` table (`provider`, `subject`, `user_id`, `email`,
      `created_at`; unique `provider` + `subject`), entity and repository.
  - [ ] Sign-in finds the user by identity.
  - [ ] **Never link to an existing account by email unless the provider says the email is
        verified** (`email_verified`), otherwise this is an account takeover. Decide whether an
        unknown verified email creates a user or is refused (per project; default: refuse, show a
        message).
  - [ ] Linking from a signed-in account: `POST /api/v1/me/identities/:provider` flow; unlinking
        refuses to remove the last way to sign in.
- [ ] **Google on the authorization page:** button → start (the authorization request is already in
      the session from phase 03) → provider → callback `GET /oauth/authorization/sso/:provider/callback`
      → resolve the user → MFA step → completion → redirect to the client.
- [x] **Magic link:** `POST /oauth/authorization/magic-link` (email) → Mailable
      `src/mail/mailables/magic-link/magic-link.mail.ts` → link to
      `GET /oauth/authorization/magic-link/:token` → resolve the user → MFA step → completion.
      Single use, 15-minute expiry, bound to the browser that asked (a cookie), same answer whether
      the email exists or not, rate limited.
- [x] **Silent login:** `oauth_clients.allow_silent_login boolean NOT NULL DEFAULT false`; when it is
      on and the web session already holds a signed-in user (and MFA when required), `GET
      /oauth/authorization` issues the code without showing the form. Off for admin. Support
      `prompt=login` to force the form.
- [ ] **Config:** provider client id/secret per provider in `src/environment/configs/`; providers
      without config do not show a button.
- [ ] **AGENTS.md:** how to add a provider; the verified-email rule.

## Tests (e2e)

- [ ] OIDC sign-in against a fake provider (a test-only module serving discovery, token and JWKS)
      completes the flow and creates the identity link.
- [ ] An unverified provider email never links to an existing account.
- [x] Magic link: works once, expires, refuses another browser, same response for unknown emails.
- [x] Silent login: on for `app`, off for `admin` (the admin form is shown even when signed in);
      `prompt=login` forces the form.
- [ ] MFA users get the MFA step after SSO and magic link. (Magic link: done; SSO: parked.)

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/07-sso-magic-link-silent-login.md, and
follow AGENTS.md. Phase 06 is done. First spike both options for OIDC (@nestjs/authentication
OidcService with a bridge route vs openid-client) against a fake provider, write the comparison and
the choice in the Outcome, and stop for my confirmation before building. After confirmation,
implement the phase as written: user_identities with the verified-email rule, Google sign-in on the
authorization page, magic link through a Mailable, silent login per client with prompt=login, and
the config and AGENTS.md updates; every method ends in the MFA step and
AuthorizationCompletionService. Add the listed e2e tests. Run build, typecheck, lint, unit and e2e
tests. Tick the checkboxes, write the Outcome section, and stop without committing.
```

## Outcome

### Spike: OIDC implementation (2026-12-05)

Both options were run against the same fake provider (discovery, authorize, token, JWKS; RS256
ID tokens with `nonce`, `email`, `email_verified`).

| | `@nestjs/authentication` `OidcService` | `openid-client` 6.9.1 (panva, OpenID-certified) |
| --- | --- | --- |
| Worked against the fake provider | Yes (throwaway test, removed) | Yes (isolated scratch script) |
| Protocol checks | Discovery, PKCE S256, state bound to a `__Host-oidc_tx` cookie, nonce, ID-token signature with cached JWKS | Discovery, PKCE S256, state, nonce, ID-token signature with JWKS; a wrong state is refused (`OAUTH_INVALID_RESPONSE`) |
| `email_verified` | Normalised as `profile.emailVerified`, true only when the same document asserts the email and its verification | Raw claims (`tokens.claims()`): we apply the rule ourselves, in one helper |
| Where the login ends | `finish()` **always** signs the user into the package's own session: the run set `__Host-sid` (7 days, `SameSite=Lax`) next to ours | Returns tokens and claims: our controller continues with `AuthorizationSignInService.signedIn` |
| What we must add | A real `SessionStore` (ours deliberately refuses), an `OidcStateStore`, an `OidcAccountResolver`, and a bridge route that reads the package session once, deletes it and clears its cookie; enabling `oidc` also adds those contracts to its production check | The transaction (state, nonce, verifier) in our existing web session (`session.authorizationSso`), one dependency (`openid-client`, with `jose` and `oauth4webapi`) |
| Presets | `google`, `github`, `microsoft` | Discovery by issuer URL (Google: `https://accounts.google.com`) |

**Recommendation: `openid-client`.** It ends where our flow needs it (claims in our handler,
then the MFA step and `AuthorizationCompletionService`), with no second session system to bridge
and clean up. The package's presets and claim normalisation are its real advantage; the
verified-email rule is small enough to own (true only for `email_verified === true` in the
verified ID token). Magic link: our own, as recommended (a table, a Mailable, a cookie binding).

**Decision (2026-12-05): SSO is parked.** Asked to confirm the OIDC choice and the rule for unknown
verified emails, the user answered "for now park SSO". Not built: the OIDC sign-in, `user_identities`
and identity linking. The comparison above stays for when it resumes.

### Magic link and silent login (2026-12-05)

Built after the SSO decision, as a commit of their own (it can be dropped if all of 07 was meant
to wait). Under the new-project rule: `mapSessionWithUser` and the code outcome changed shape
outright.

- **Magic link** (our own, as recommended): `magic_links` (uuid id, SHA-512 `token_hash`, user,
  `created_at`, `expires_at`; one migration), `MagicLinkRepository`,
  `AuthorizationMagicLinkService`, `AuthorizationMagicLinkController`.
  - "Email me a sign-in link" is a second button on the login form (`formaction`), so it reuses
    the email field. `POST /oauth/authorization/magic-link` → "check your email" page
    (`GET /oauth/authorization/magic-link`) → the mailed `GET /oauth/authorization/magic-link/:token`
    → `signedIn` (MFA step, then the code).
  - **Bound to the browser** by the session, not a separate cookie: the link's id is kept in
    `session.authorizationMagicLink`, the token is only in the email. Another browser, or a mail
    scanner, has no id: refused, and the link stays usable. Using it is a read then a
    `nativeDelete` whose count decides, so two clicks cannot both win. 15 minutes; expired rows
    are dropped on the next request.
  - **Same answer for unknown emails:** the session gets a random id that names no row, the page
    is the same, and the mail is sent from an after-commit listener (`MagicLinkRequestedListener`,
    event `auth.magic-link.requested`) that the request does not wait for, so timing does not
    tell either. What remains is one indexed insert for known emails.
  - Rate limited with the `login-per-ip` / `login-per-email` throttlers (`email` field).
- **Silent login:** `oauth_clients.allow_silent_login` (default false; one migration),
  `oauth:generate-client --allow-silent-login`, `oauth:client:update --allow-silent-login on|off`.
  `AuthorizationSignInService.silentSignIn` runs on `GET /oauth/authorization` after the request
  checks: a browser signed in to the authorization server goes through `signedIn` with the
  second factor it had, so a sign-in without one still gets the MFA step when needed. The page
  uses `@Render`, so it ends in a redirect by throwing `SilentSignInError` for
  `SilentSignInFilter`. `prompt=login` shows the form (`prompt` is otherwise ignored: no OIDC
  `prompt=none` errors).
  - The web session records `secondFactor` (`session.auth`, typed in `SessionData` now); the code
    outcome carries it (`true` after the MFA step and a user-verified passkey).
- **Fixed: session fixation in the web sign-in.** `mapSessionWithUser` wrote `session.auth` on the
  session object from before `regenerate`, then saved that object: the browser got a new,
  empty session (never signed in), and the old id was written back to the store **signed in**.
  It now takes the request and writes on the regenerated session. No test read the web session
  after a sign-in (`WebGuard` reads it), which is why it went unnoticed. The
  e2e test "signs in the new session id only" fails on the old code (checked); the unit spec
  of `mapSessionWithUser` was rewritten for the new signature and the corrected behaviour.
- **Tests:** `test/auth/magic-link-and-silent-login.e2e-spec.ts` (10): the link works once and
  only in the asking browser (another browser refused without using it up), expiry, the same
  page and no mail for an unknown email, refused without the authorization page, the MFA step
  after a link; silent login on for an allowing client and off for one that does not (admin),
  `prompt=login`, the MFA step for a `require_mfa` client after a password-only sign-in, and
  the session fixation regression. The CLI flag in `oauth-client.e2e-spec.ts`.
- **Checks:** build, typecheck, lint, unit (411), e2e (183); `migration:check` clean; both
  migrations rolled back and run again on the dev database.
- **Not done:** the SSO items above (parked); a manual check in a real browser.
