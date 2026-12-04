# 04 — Standard parameter names (backward compatible)

**Status: not started.** Runs **after** the MikroORM migration (README, order).

Goal: our apps can use standard OAuth client libraries (AppAuth, oidc-client-ts, expo-auth-session).
The standard names are accepted **next to** the current ones. Requests with the old names behave and
answer exactly as before (README decision 4).

## Tasks

- [ ] **Authorize request**, standard form:
      `response_type=code`, `client_id`, `redirect_uri`, `state`, `code_challenge`,
      `code_challenge_method=S256` (`plain` refused).
  - [ ] The grant comes from the client's registration (`pkce` when a challenge is sent and the
        client is registered for it, `authorization-code` otherwise).
  - [ ] `S256` = base64url(SHA-256(verifier)) with no padding (RFC 7636 §4.2); store it as
        `algorithm: 'sha256'` so the existing comparison is reused.
  - [ ] Old form (`grant_type`, `redirect_url`, `algorithm=sha256|sha512`) keeps working.
  - [ ] Errors after the redirect URI is validated redirect back with `error=…&state=…`
        (`invalid_request`, `unauthorized_client`, `access_denied`, `unsupported_response_type`)
        for the standard form only; the old form keeps the error page.
- [ ] **Token request**, standard form:
  - [ ] `grant_type=authorization_code` with `code`, `redirect_uri`, `client_id`, and
        `code_verifier` (PKCE) or client authentication (confidential client). `redirect_uri` and
        `client_id` are **required** here (phase 01 made them optional only for the old names).
  - [ ] `grant_type=refresh_token` unchanged.
  - [ ] Client authentication: `client_secret_basic` (HTTP Basic, RFC 6749 §2.3.1) accepted next to
        `client_id` / `client_secret` in the body. Both at once is an error.
  - [ ] `application/x-www-form-urlencoded` and JSON bodies both accepted.
  - [ ] **Drop the `Accept: application/json` → 404 rule** on `/oauth/token` for all requests.
- [ ] **Token response:** add `token_type: "Bearer"` and `expires_in` (seconds, omitted when the
      token never expires) to every response. Keep `type`, `expires_at`, `access_token`,
      `refresh_token`. Update the Swagger response class.
- [ ] **Errors (RFC 6749 §5.2)** for standard-form requests: 400
      `{ error, error_description }` with `invalid_request`, `invalid_grant`,
      `unsupported_grant_type`, `invalid_client` (401 + `WWW-Authenticate: Basic` when Basic was
      used). Old-form requests keep 422 with the validation array.
- [ ] **Bearer errors (RFC 6750):** `AccessTokenGuard` 401s carry
      `WWW-Authenticate: Bearer error="invalid_token"` (or no `error` when no token was sent).
- [ ] **Swagger and README:** document the standard names first, the old ones as deprecated
      aliases.
- [ ] **AGENTS.md:** the old names are aliases kept for existing apps; new code and new apps use the
      standard names.

## Tests (e2e)

- [ ] Full flow with standard names: authorize (`response_type=code`, `S256`) → callback → token
      (`authorization_code` + `code_verifier`) → refresh. Prefer driving it with a real client
      library helper or hand-built requests that match the RFC examples.
- [ ] Confidential client with `client_secret_basic`.
- [ ] Standard-form errors: wrong verifier → 400 `invalid_grant`; unknown grant → 400
      `unsupported_grant_type`; bad client → 401 `invalid_client`; `plain` method refused.
- [ ] Old-form requests: same responses as before (existing tests pass unchanged).
- [ ] A token request without `Accept: application/json` succeeds.
- [ ] `WWW-Authenticate` on bearer 401s.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass; existing auth e2e tests pass with unchanged assertions.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/04-standard-wire-format.md, and follow
AGENTS.md. Phases 01, 02a, 10, 03, the MikroORM migration and 02b are done. Implement phase 04 as written: accept the standard OAuth names
(response_type=code, redirect_uri, code_challenge_method=S256, grant_type=authorization_code with
code_verifier, client_secret_basic, form-urlencoded bodies) next to the existing ones; add
token_type and expires_in to token responses; answer standard-form requests with RFC 6749 §5.2
errors and old-form requests exactly as today; add RFC 6750 WWW-Authenticate on bearer 401s; drop
the Accept-header 404 on /oauth/token. Existing e2e tests must pass with unchanged assertions; add
the listed tests, starting with a full standard-name flow. Run build, typecheck, lint, unit and e2e
tests. Tick the checkboxes, write the Outcome section, and stop without committing. If a task turns
out wrong or impossible, stop and explain instead of improvising.
```

## Outcome

_Not run yet._
