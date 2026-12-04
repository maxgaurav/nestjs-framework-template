# 09 — Later, only if needed

**Status: not started.** Each item is independent; do one only when a project needs it.

## Scopes (on demand)

When an app needs tokens limited to part of the API.

- [ ] Use the `scopes` columns added empty in phase 01 (`oauth_clients`: what the client may get;
      `oauth_authorization_challenges` and `oauth_access_tokens`: what the code and token carry).
      Granted automatically from the client; **no consent screen**. CLI: `--scope` on
      `oauth:generate-client` / `oauth:client:update`.
- [ ] Optional `scope` parameter on authorize / token narrows the client's scopes; the token
      response returns `scope`.
- [ ] `@RequireScopes('orders:write')` decorator checked by `AccessTokenGuard`.
- [ ] e2e: a token without the scope gets 403 `insufficient_scope` (RFC 6750 §3.1).

Prompt:

```text
Read oauth-hardening-plan/README.md and the "Scopes" section of
oauth-hardening-plan/09-later-if-needed.md, and follow AGENTS.md. Implement scopes as written,
using the scopes columns that already exist: automatic grant with optional narrowing, scope in the token
response, a @RequireScopes decorator enforced by AccessTokenGuard, and the e2e tests. Run build,
typecheck, lint, unit and e2e tests. Tick the checkboxes, write an Outcome note in this file, and
stop without committing.
```

## `client_credentials` grant (our own backend services)

When one of our services must call the API as itself, with no user.

- [ ] `GrantTypes.ClientCredentials = 'client_credentials'`, a `GrantTypeImplementation` under
      `src/auth/grant-types/client-credentials/`: confidential clients only; access token with
      `user_id = NULL`; **no refresh token**.
- [ ] `AccessTokenGuard` and `@AuthUser()` handle tokens without a user (`@AuthClient()` decorator).
- [ ] e2e: issue, call an endpoint that allows client tokens, refused on user-only endpoints.

Prompt:

```text
Read oauth-hardening-plan/README.md and the "client_credentials" section of
oauth-hardening-plan/09-later-if-needed.md, and follow AGENTS.md. Implement the client_credentials
grant as written, with no refresh token, an @AuthClient() decorator, and user-only endpoints
refusing client tokens. Add the e2e tests. Run build, typecheck, lint, unit and e2e tests. Tick the
checkboxes, write an Outcome note in this file, and stop without committing.
```

## Standard JWT claims and a JWKS endpoint

When another of our services must check tokens without this app's database.

- [ ] Access tokens carry `iss`, `sub`, `aud` (client id), `exp`, `iat`, `jti` (the row id),
      `client_id`, `scope` and `amr` (how the user signed in: `pwd`, `otp`, `hwk`, `fed`), following
      RFC 9068. The row lookup in this app stays, so revocation still works here.
- [ ] `GET /.well-known/jwks.json` publishes the public key (`kid`); key rotation keeps the previous
      key listed until its tokens expire.
- [ ] Other services must accept the trade-off: they cannot see revocation before `exp`, so this
      suits short access-token lifetimes.

Prompt:

```text
Read oauth-hardening-plan/README.md and the "Standard JWT claims and a JWKS endpoint" section of
oauth-hardening-plan/09-later-if-needed.md, and follow AGENTS.md. Implement it as written: RFC 9068
claims including amr, keeping the database row check in this app, a JWKS endpoint with kid and
rotation support, and e2e tests that verify a token with only the JWKS. Run build, typecheck, lint,
unit and e2e tests. Tick the checkboxes, write an Outcome note in this file, and stop without
committing.
```

## Outcome

_Nothing done yet._
