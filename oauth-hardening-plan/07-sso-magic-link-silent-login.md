# 07 — Google SSO, magic link, silent login

**Status: not started.** Runs **after** the MikroORM migration (README, order).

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
- [ ] **Magic link:** `POST /oauth/authorization/magic-link` (email) → Mailable
      `src/mail/mailables/magic-link/magic-link.mail.ts` → link to
      `GET /oauth/authorization/magic-link/:token` → resolve the user → MFA step → completion.
      Single use, 15-minute expiry, bound to the browser that asked (a cookie), same answer whether
      the email exists or not, rate limited.
- [ ] **Silent login:** `oauth_clients.allow_silent_login boolean NOT NULL DEFAULT false`; when it is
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
- [ ] Magic link: works once, expires, refuses another browser, same response for unknown emails.
- [ ] Silent login: on for `app`, off for `admin` (the admin form is shown even when signed in);
      `prompt=login` forces the form.
- [ ] MFA users get the MFA step after SSO and magic link.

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

_Not run yet._
