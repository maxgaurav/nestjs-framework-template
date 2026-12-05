# OAuth server hardening plan

Status: **01, 02a, 10, 03, the MikroORM migration, 02b and 04 done**. Plan written 2026-12-04 against `master` @ `a222dde`.

Specs: [RFC 6749](https://www.rfc-editor.org/rfc/rfc6749) (OAuth 2.0) ·
[RFC 7636](https://www.rfc-editor.org/rfc/rfc7636) (PKCE) ·
[RFC 6750](https://www.rfc-editor.org/rfc/rfc6750) (bearer tokens) ·
[RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) (OAuth 2.0 Security BCP) ·
[OAuth 2.1 draft](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/) ·
[OAuth for browser-based apps](https://datatracker.ietf.org/doc/draft-ietf-oauth-browser-based-apps/) ·
[`@nestjs/authentication`](https://docs.nestjs.com/security/authentication)

## Scope

This server is a **first-party authorization server**: it signs users into **our own apps** (SPAs,
native apps, our backends), never third-party systems. Every way of signing in (password, Google
and other SSO, passkeys, MFA, magic link) runs on the **authorization page**
(`src/auth/controllers/authorization/authorization.controller.ts`), and only this server issues
authorization codes and tokens.

So the target is **not** the full OAuth spec. Consent screens, acting as an OpenID Connect provider,
dynamic client registration, server metadata and token introspection are out of scope (see the end).

## Why

A review on 2026-12-04 compared this server with the OAuth specs and with `@nestjs/authentication`
1.0.0:

- The flows are sound (authorization code, PKCE, one-time codes bound to the client, refresh
  rotation bound to the client, RS256, tokens revocable through database rows).
- **Two serious security gaps:** the redirect URL is never checked against the client (with the
  `pkce` grant this lets an attacker take over an account), and authorization codes never expire.
- The encryption behind the login form token uses AES-256-CTR with a fixed IV and no integrity
  check, so it can be tampered with; RSA keys are 2048-bit and passwords use bcrypt at cost 10.
- Several hardening gaps: plain-text client secrets, no `Cache-Control: no-store` on token responses,
  no detection of refresh-token reuse, no rate limiting.
- The parameter names, grant names, token response and error format are our own, so standard
  client libraries (AppAuth, oidc-client-ts, expo-auth-session) cannot be used.
- `@nestjs/authentication` is **not an authorization server** (no clients, authorize endpoint,
  grants or scopes). We keep our server and only borrow its MFA and passkey checks (phase 06).

## Current state (inventory)

| Area | Today |
| ---- | ----- |
| Grants | `password` (deprecated), `authorization-code`, `pkce`, `refresh_token` (`GrantTypes`, `GrantTypeMappings` in `src/auth/strategies/access-token/access-token.service.ts`) |
| Authorize page | `GET /oauth/authorization` (login), `POST password`, `GET password`, `GET restart-login`, `POST login` → `302 redirect_url?code&state`. The authorization request travels encrypted in a form field (`token`) |
| Token endpoint | `POST /oauth/token`, `LoginAccessTokenGuard` → passport-custom `accessToken` strategy → grant class. Response `{ type, access_token, refresh_token, expires_at }`. Errors: 422 with a validation array. Requires `Accept: application/json` (404 otherwise) |
| Clients | `oauth_clients`: `id`, `name`, `secret` (plain text), `is_revoked`, `grant_type` (one per client). No redirect URIs, origins or client type |
| Codes | `oauth_authorization_challenges`: deleted on use; **no expiry**; not bound to a redirect URI |
| Tokens | Access and refresh tokens are database rows; the bearer string is an RS256 JWT holding only the row id. Lifetimes hard-coded in `src/environment/configs/jwt.ts` (30 / 60 days) |
| Refresh | Rotated: the old access token row is deleted, a new pair is issued. Reuse is rejected but not detected |
| Bearer check | `AccessTokenGuard` (extends passport `AuthGuard` but overrides `canActivate`; no passport use) |
| Passport | `@nestjs/passport`, `passport`, `passport-custom`, `passport-jwt`, `passport-local`. Only two `passport-custom` strategies are used |
| Sessions | `express-session` on web routes only (`STATELESS_ROUTES` exclude `api/*`, `oauth/token`, …), `@UseSession()` opt-in with `SameOriginMiddleware` |
| CORS | `origin: ALLOWED_ORIGINS` (default `*`), no `credentials` |
| Repositories | Legacy `*RepoService` under `src/auth/services/` (client, access token, refresh token, authorization challenge) |
| Cryptography | RSA 2048 / `RS256`; bcrypt cost 10 for passwords; `HashEncryptService` uses AES-256-CTR with a fixed IV (`APP_ENCRYPT_HEX_KEY`, default constant) and an scrypt key with the fixed salt `'salt'`, no integrity check |
| Tests | e2e: `test/auth/authorization.e2e-spec.ts`, `authorization-code-flow.e2e-spec.ts`, `oauth-token.e2e-spec.ts` |

## Phases

Each phase leaves the app building, booting and passing tests, so each can be its own commit (or a
few). Every phase file ends with a **prompt** to paste into Claude Code to run that phase.

Phases run in two stages around the **MikroORM migration** (`migrate-mikro-orm/`), in the order of
this table:

- **Before MikroORM:** the security fixes and the phases that barely touch the database. Their
  HTTP-level e2e tests then protect the auth flows while MikroORM replaces the data layer, and the
  migration has only a little more schema to port.
- **After MikroORM:** the phases heavy on tables, entities and transaction behaviour (refresh-token
  families, MFA, passkeys, identities), so they are written once, on the final ORM.

| Order | #  | Phase | Depends on | Status |
| ----- | -- | ----- | ---------- | ------ |
| –  | 00 | Password grant marked deprecated (AGENTS.md, README, JSDoc, Swagger) | – | ✅ |
| 1  | 01 | [Client registry: redirect URIs, codes, PKCE, `scopes` columns](./01-client-registry-and-codes.md) | – | ✅ |
| 2  | 02a | [Quick fixes: hashed client secrets, no-store, rate limits](./02a-quick-fixes.md) | 01 | ✅ |
| 3  | 10 | [Cryptography upgrade: RSA 4096 / RS512, argon2id, AES-GCM](./10-cryptography-upgrade.md) | 02a | ✅ |
| 4  | 03 | [Structure clean-up: remove Passport, one completion path](./03-structure-cleanup.md) | 02a | ✅ |
| 5  | –  | **MikroORM migration** ([`migrate-mikro-orm/`](../migrate-mikro-orm/README.md), phases 01–10) | 03 | ✅ |
| 6  | 02b | [Per-client token lifetimes, refresh-token reuse detection](./02b-refresh-and-lifetimes.md) | MikroORM | ⬜✅ |
| 7  | 04 | [Standard parameter names (standard only; see Outcome)](./04-standard-wire-format.md) | 02b | ✅ |
| 8  | 05 | [Cookie mode for SPAs, one session per SPA](./05-cookie-mode-spa.md) | 04 | ✅ |
| 8  | 06 | [MFA and passkeys on the authorization page](./06-mfa-and-passkeys.md) | MikroORM, 03 | ✅ |
| 9  | 07 | [Google SSO, magic link, silent login](./07-sso-magic-link-silent-login.md) | 06 | ⏸ SSO parked; magic link + silent login ✅ |
| 10 | 08 | [Native apps on PKCE (the password grant stays, deprecated)](./08-native-apps-and-password-removal.md) | 04, 07 | ✅ (A; B cancelled) |
| –  | 09 | [Later, only if needed](./09-later-if-needed.md) | – | ⬜ |

Notes:
- Phase numbers are names, not the order: phase 10 was added last, and phase 02 was split into 02a
  (before MikroORM) and 02b (after).
- Phases 05 and 06 can run in either order or in parallel.
- The MikroORM spike (its phase 01) is **GO**. Its baseline was taken before the OAuth stage, so it
  is refreshed after OAuth 03, before MikroORM phase 02 (MikroORM plan, phase 01).
- **Migrations keep their current format throughout** (`export default { up, down }` with
  `QueryInterface`, umzug, `SequelizeMeta`): MikroORM decision 9 keeps them, so phases before and
  after the migration write them the same way. After it, MikroORM's read-only `migration:check`
  catches drift between entities and migrations.

## Decisions

1. **First-party only** (see Scope). Judge every change against what our own apps need.
2. **Keep our own server.** `@nestjs/authentication` is used only for MFA and passkey checks
   (`MfaService`, `PasskeyService`), with `globalGuard: false`, behind our own store adapters.
3. **The `password` grant is deprecated.** It stays only for apps migrating from older codebases.
   Do not extend it. **It is kept, not removed** (decided 2026-12-05): phase 08 no longer removes
   it.
4. ~~**Backward compatibility:** the old parameter and grant names keep their current behaviour and
   response format.~~ Superseded (2026-12-05) by the new-project rule: phase 04 replaced the old
   names with the standard ones. Only the deprecated `password` grant keeps its old 422 errors.
   **Exception:** redirect URI registration (phase 01) applies to every request, old names
   included, because it closes a takeover.
5. **Redirect URIs:** a list per client (`redirect_uris`), matched by exact string comparison, no
   wildcards, no prefix matching. Custom schemes (`com.example.app:/callback`) are allowed for native
   apps. A client with an empty list cannot use the authorization page.
6. **Token lifetimes per client**, in seconds: `access_ttl` and `refresh_ttl`, **default 30 days
   each, nullable**. `NULL` means the token never expires; it exists for development. In
   production, boot logs a warning listing clients with a `NULL` lifetime. The hard-coded lifetimes
   in `src/environment/configs/jwt.ts` are removed.
7. **Client secrets are stored as SHA-512 hashes** and compared in constant time. They are random
   40-byte values, so a slow password hash is not needed. A secret is shown once, when created.
8. **Refresh tokens:** rotation, a token family, and **reuse detection**. Reusing a rotated token
   within a 30-second grace window returns the same successor pair (parallel requests, several
   tabs); after that it revokes the whole family.
9. **Cookie mode is per client** (`token_delivery: body | cookie`). SPAs are subdomains of the API's
   registrable domain (`app.example.com`, `admin.example.com`, API on `api.example.com`). **Each
   SPA has its own session:** per-client cookie names, chosen from the request `Origin`.
   **No `Referer` fallback:** files live in buckets behind signed links; a project that needs direct
   file access handles it itself.
10. **Columns are added in the phase that uses them**, not all up front. Exception: `scopes`
    (decision 13).
11. **Legacy `*RepoService` classes are renamed** to `src/repositories/<name>/<name>.repository.ts`
    when a phase touches them (AGENTS.md rule).
12. **Stronger cryptography** (phase 10): RSA 4096 with `RS512` and a `kid`; **argon2id** from
    `node:crypto` for passwords instead of bcrypt (bcrypt hashes upgraded on sign-in, the package
    removed once none are left); AES-256-GCM with a random IV and an HKDF-SHA-512 key instead of
    AES-256-CTR with a fixed IV; SHA-512 / HKDF-SHA-512 for the remaining hashes. PKCE stays `S256`
    (fixed by the spec).
13. **`scopes text[] NOT NULL DEFAULT '{}'`** exists from phase 01 on `oauth_clients`,
    `oauth_authorization_challenges` and `oauth_access_tokens`, even though nothing uses it until
    scopes are needed (phase 09).

## Main risks

| Risk | Mitigation |
| ---- | ---------- |
| **Existing clients have no redirect URIs**, so their authorization page stops working after phase 01 | `oauth:client:update --add-redirect-uri …` to register them; an upgrade note in phase 01's Outcome. Deploy with the URIs registered |
| Hashing secrets is one-way: a lost secret cannot be shown again | Secrets are already shown once at creation. `oauth:client:update --rotate-secret` issues a new one |
| A default 30-day access token is long | Tokens are database rows and can be revoked at once. Set shorter lifetimes per client (admin) |
| `NULL` lifetimes reaching production | Boot warning in production (decision 6) |
| Rate limits are per process in cluster mode | Documented; storage is pluggable if a project needs shared limits |
| Parallel refreshes trip reuse detection | Grace window (decision 8) plus a single in-flight refresh in SPA clients |
| A taken-over sibling subdomain is "same site" | Origin allowlist on cookie requests, `__Host-` cookies, DNS audit (phase 05) |
| `@nestjs/authentication` is new (1.0.0 on 2026-12-04) | Used only through our adapters; phase 06 starts with a spike |
| Changing the signing key logs users out | `--rotate` keeps the previous key for verification; drop it only when ready (phase 10) |
| argon2id at 64 MiB per hash under a burst of sign-ins | Per-process concurrency limit plus the phase 02a rate limits; parameters configurable |
| Login pages open during the phase 10 deploy fail once | The form token format changes; the user restarts sign-in. Deploy note in phase 10 |

## Out of scope

Consent screens, OpenID Connect provider (`id_token`, `userinfo`, discovery), dynamic client
registration, server metadata (RFC 8414), token introspection (RFC 7662), DPoP, mTLS, PAR. These are
needed only when third parties sign in through this server.

## Using the prompts

Each phase file has a **Prompt** section. Paste it into Claude Code from the repository root. The
prompt asks Claude to read this README and the phase file, do the tasks, tick the checkboxes, fill in
**Outcome**, and stop without committing. Review, then commit the phase.
