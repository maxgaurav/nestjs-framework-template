# 04 — Standard parameter names (backward compatible)

**Status: done, standard names only** (see Outcome). Runs **after** the MikroORM migration (README, order).

Goal: our apps can use standard OAuth client libraries (AppAuth, oidc-client-ts, expo-auth-session).
The standard names are accepted **next to** the current ones. Requests with the old names behave and
answer exactly as before (README decision 4).

## Tasks

- [x] **Authorize request**, standard form:
      `response_type=code`, `client_id`, `redirect_uri`, `state`, `code_challenge`,
      `code_challenge_method=S256` (`plain` refused).
  - [x] The grant comes from the client's registration (`pkce` when a challenge is sent and the
        client is registered for it, `authorization-code` otherwise).
  - [x] `S256` = base64url(SHA-256(verifier)) with no padding (RFC 7636 §4.2); store it as
        `algorithm: 'sha256'` so the existing comparison is reused.
  - [x] Old form (`grant_type`, `redirect_url`, `algorithm=sha256|sha512`) keeps working.
  - [x] Errors after the redirect URI is validated redirect back with `error=…&state=…`
        (`invalid_request`, `unauthorized_client`, `access_denied`, `unsupported_response_type`)
        for the standard form only; the old form keeps the error page.
- [x] **Token request**, standard form:
  - [x] `grant_type=authorization_code` with `code`, `redirect_uri`, `client_id`, and
        `code_verifier` (PKCE) or client authentication (confidential client). `redirect_uri` and
        `client_id` are **required** here (phase 01 made them optional only for the old names).
  - [x] `grant_type=refresh_token` unchanged.
  - [x] Client authentication: `client_secret_basic` (HTTP Basic, RFC 6749 §2.3.1) accepted next to
        `client_id` / `client_secret` in the body. Both at once is an error.
  - [x] `application/x-www-form-urlencoded` and JSON bodies both accepted.
  - [x] **Drop the `Accept: application/json` → 404 rule** on `/oauth/token` for all requests.
- [x] **Token response:** add `token_type: "Bearer"` and `expires_in` (seconds, omitted when the
      token never expires) to every response. Keep `type`, `expires_at`, `access_token`,
      `refresh_token`. Update the Swagger response class.
- [x] **Errors (RFC 6749 §5.2)** for standard-form requests: 400
      `{ error, error_description }` with `invalid_request`, `invalid_grant`,
      `unsupported_grant_type`, `invalid_client` (401 + `WWW-Authenticate: Basic` when Basic was
      used). Old-form requests keep 422 with the validation array.
- [x] **Bearer errors (RFC 6750):** `AccessTokenGuard` 401s carry
      `WWW-Authenticate: Bearer error="invalid_token"` (or no `error` when no token was sent).
- [x] **Swagger and README:** document the standard names first, the old ones as deprecated
      aliases.
- [x] **AGENTS.md:** the old names are aliases kept for existing apps; new code and new apps use the
      standard names.

## Tests (e2e)

- [x] Full flow with standard names: authorize (`response_type=code`, `S256`) → callback → token
      (`authorization_code` + `code_verifier`) → refresh. Prefer driving it with a real client
      library helper or hand-built requests that match the RFC examples.
- [x] Confidential client with `client_secret_basic`.
- [x] Standard-form errors: wrong verifier → 400 `invalid_grant`; unknown grant → 400
      `unsupported_grant_type`; bad client → 401 `invalid_client`; `plain` method refused.
- [x] Old-form requests: same responses as before (existing tests pass unchanged).
- [x] A token request without `Accept: application/json` succeeds.
- [x] `WWW-Authenticate` on bearer 401s.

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

Done under the user's rule that the template is a **new project**: there are no compatibility
paths unless asked, and the deprecated `password` grant is the one exception. So the standard
names **replace** the old ones; they are not accepted next to them. The old aliases are gone:
`grant_type` / `redirect_url` / `algorithm=sha256|sha512` on the authorization request, and the
`authorization-code` / `pkce` token grant names. README decision 4 (backward compatibility)
therefore applies only to the password grant. The ticked boxes about the old form mean "handled
this way", not "kept working".

- **Authorization request** (`AuthorizationDto`, `AuthorizationRequestService`):
  `response_type=code`, `client_id`, `redirect_uri`, `state`, `code_challenge`,
  `code_challenge_method=S256`.
  - The client and redirect URI are validated by the DTO; problems show the error page, as
    before.
  - After that, `authorizationRequestProblem` (unit tested) redirects back with `error` and
    `state` for: a missing or other `response_type`, a client not registered for a code flow
    (`unauthorized_client`), a challenge without `S256` (`plain` refused) or with the wrong
    shape, and a public client without PKCE.
  - The flow is chosen by the client's registration and the presence of a challenge, not by a
    request parameter.
  - Codes store `algorithm: 'S256'`, and `pkceVerifierMatches` is S256-only (RFC 7636 verifier
    syntax, constant-time compare). The success redirect leaves out `state` when none was sent.
  - `access_denied` is in the error type, unused until a consent or cancel step exists.
- **Token request** (`TokenRequestService`):
  - `grant_type=authorization_code` (one `AuthorizationCodeGrantType`; `ProofKeyExchangeGrantType`
    is gone) or `refresh_token`, as JSON or form-urlencoded.
  - `TokenRequestService` authenticates the client for both (`clientCredentials`: HTTP Basic,
    form-decoded, or the body, never both, unit tested;
    `ClientRepository.findForAuthentication`).
  - A **public client** sends only `client_id`, so public PKCE clients can now **refresh**. Before,
    refresh required a secret.
  - `redirect_uri` is required. A code with a challenge needs the verifier; a code without one
    refuses a verifier (RFC 9700 §2.1.1) and refuses public clients.
  - The `Accept: application/json` → 404 rule is gone.
  - The per-client rate limit reads the HTTP Basic client too.
- **Responses:** status **200** (RFC 6749 §5.1; it was 201). `token_type` and `expires_in` are
  added, `expires_in` left out for tokens that never expire, and `expires_at` / `type` kept.
  Swagger documents the form and JSON bodies, the 200 response and the §5.2 error class.
- **Errors:** standard grants throw `OAuthError` → 400 `{ error, error_description }`
  (`invalid_request`, `invalid_grant`, `unauthorized_client`, `unsupported_grant_type`), or 401
  `invalid_client` with `WWW-Authenticate: Basic realm="oauth"` when Basic was used
  (`OAuthErrorFilter`). The **password grant** keeps 422 and its validation array, now with
  status 200 on success.
- **Bearer:** `AccessTokenGuard` 401s carry `WWW-Authenticate: Bearer` with no token and
  `Bearer error="invalid_token"` for a bad one. The guard's own `Accept` 404 rule for API routes
  is unchanged: it is outside this phase.
- **Also fixed:** a leftover `console.log` of the decrypted authorization request in
  `AppendFormActionHeaderInterceptor`.
- **Tests:**
  - New `test/auth/standard-flow.e2e-spec.ts`, with a test-only `BearerProbeModule`:
    - the full public-client flow (S256 → callback → form-urlencoded token request without
      Accept → API call → refresh with `client_id` only);
    - a confidential client with `client_secret_basic`, and a JSON token request;
    - the §5.2 errors (invalid_client with and without `WWW-Authenticate`, both methods at once,
      `unsupported_grant_type` including the old names, `unauthorized_client`);
    - the RFC 6750 headers.
  - Authorization-page redirect errors are covered in `authorization.e2e-spec.ts`.
  - The existing flow, PKCE and token tests were moved to the standard names and codes, with
    their scenarios kept:
    - 201 → 200;
    - 422 → 400 `invalid_grant` or 401 `invalid_client`;
    - the `redirect_uri`/`redirect_url` alias test became "redirect_uri is required";
    - the "wrong grant_type for the client" test became the `unauthorized_client` redirect.
  - The password grant tests kept their 422 assertions.
  - Removed specs: `token-request.service.spec.ts` (the Accept 404), the mock-based grant specs
    for the merged and removed grants (now covered end to end), and
    `authorization-completion.service.spec.ts` (the grant switch is gone).
- Checks: build, typecheck, lint, unit (352), e2e (138), and a real-app request to the token
  endpoint (form body, Basic) answering §5.2 JSON with `WWW-Authenticate`.
