# 05 — Cookie mode for SPAs, one session per SPA

**Status: done** (see Outcome). Runs **after** the MikroORM migration (README, order).

Goal: SPAs on our subdomains (`app.example.com`, `admin.example.com`, API on `api.example.com`) keep
their tokens in `HttpOnly` cookies that JavaScript cannot read. Each SPA has its own session. Native
apps keep tokens in the response body.

Our access tokens are already database rows (the JWT holds only the row id), so a cookie carrying
one is a server-side session: revocable at once, with no `express-session` store. API routes stay
stateless in the AGENTS.md sense.

## Flow

```
SPA (app.example.com)                        API + auth server (api.example.com)
 1. verifier, S256 challenge, state
 2. full-page redirect ──────────────────────► GET /oauth/authorization?response_type=code&client_id&redirect_uri&code_challenge&state
 3. ◄── 302 app.example.com/callback?code&state (check state)
 4. fetch POST /oauth/token, credentials:'include'
    { grant_type: authorization_code, client_id, code, code_verifier, redirect_uri }
                                                Origin must be one of the client's allowed_origins
 5. ◄── 200 { token_type, expires_in }          no tokens in the body
        Set-Cookie: __Host-at-app=…   ; Set-Cookie: __Secure-rt-app=…
 6. fetch /api/v1/…, credentials:'include' ──► Origin → client → read only __Host-at-app
 7. on 401: POST /oauth/token { grant_type: refresh_token, client_id }  (refresh token from cookie)
 8. POST /oauth/logout ──────────────────────► revoke this client's tokens, clear its cookies
```

## Tasks

- [x] **Migration** on `oauth_clients`:
  - [x] `token_delivery varchar NOT NULL DEFAULT 'body'` (`body` | `cookie`);
  - [x] `cookie_slug varchar NULL UNIQUE` (`[a-z0-9-]{1,20}`), required when `token_delivery =
        'cookie'`;
  - [x] `allowed_origins text[] NOT NULL DEFAULT '{}'`.
- [x] **Registration rules** (repository + CLI validation): cookie mode only for public clients on
      the code + PKCE flow; at least one origin; each origin is `https://host[:port]` (or
      `http://localhost:port`), with no path; **an origin may belong to only one cookie client**.
      CLI options: `--token-delivery`, `--cookie-slug`, `--add-origin` / `--remove-origin`.
- [x] **Token endpoint for cookie clients:**
  - [x] the request `Origin` must be one of the client's `allowed_origins` (403 otherwise);
  - [x] answer `{ token_type, expires_in }` with no tokens in the body, and set:
        `__Host-at-<slug>`: `HttpOnly; Secure; SameSite=Strict; Path=/`, no `Domain`,
        `Max-Age` = access lifetime (session cookie when `NULL`);
        `__Secure-rt-<slug>`: `HttpOnly; Secure; SameSite=Strict; Path=/oauth/token`, no `Domain`,
        `Max-Age` = refresh lifetime;
  - [x] `refresh_token` grant reads the refresh token from `__Secure-rt-<slug>` when the body has
        none; rotation and the grace window from phase 02b apply;
  - [x] a new sign-in revokes the token pair the browser's existing cookie for that client points
        to.
- [x] **`AccessTokenGuard`:**
  - [x] an `Authorization` header wins;
  - [x] otherwise map `Origin` → cookie client → read only `__Host-at-<slug>`; no `Origin` or an
        unknown one → 401 (**no `Referer` fallback**);
  - [x] the token row's client must be that client;
  - [x] for cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE`, require
        `Content-Type: application/json` (forces a CORS preflight). Reuse the origin logic of
        `SameOriginMiddleware` where it fits.
- [x] **`POST /oauth/logout`:** for cookie clients, revoke the token family behind the client's
      cookie and clear both cookies (`Max-Age=0`); for body clients, revoke the bearer token sent.
      Origin-checked. Plus `POST /oauth/logout?everywhere=1`: revoke every token of the user.
- [x] **CORS:** `credentials: true`; allowed origins = `ALLOWED_ORIGINS` plus every active cookie
      client's `allowed_origins`, read at boot. Boot fails when `ALLOWED_ORIGINS` is `*` and any
      cookie client exists. (Adding a client then needs a restart; note it in AGENTS.md.)
- [x] **`STATELESS_ROUTES`:** add `oauth/logout`.
- [x] **AGENTS.md:** update "Cookie authentication on an API route" with cookie-mode tokens as the
      second documented case: per-client cookies, Origin → client, JSON-only unsafe methods, no
      Referer fallback.
- [x] **README:** how to register a cookie client and what the SPA does (`credentials: 'include'`,
      `GET /api/v1/me` on start-up, one in-flight refresh on 401, retry once).
- [x] **Operations note (README):** deploy SPAs on subdomains of the API's registrable domain;
      preview builds on shared hosts (`*.vercel.app`, `*.netlify.app`) use body mode; audit DNS for
      dangling CNAMEs; local development proxies `/api` and `/oauth` through the SPA dev server.

## Tests (e2e)

- [x] Cookie client full flow: tokens absent from the body, both cookies set with the exact
      attributes.
- [x] **Two clients in one browser:** sign in on `app` and `admin`; both sessions work at once.
- [x] An `admin` cookie sent with `Origin: https://app.example.com` is refused.
- [x] Token request from an origin not registered for the client → 403.
- [x] Cookie-authenticated `POST` with `Content-Type: text/plain` or a foreign `Origin` → 403.
- [x] Refresh from the cookie rotates and resets both cookies.
- [x] Logout on `app` leaves `admin` signed in; `everywhere` signs out both.
- [x] Body-mode clients behave exactly as before.
- [x] Boot fails with `ALLOWED_ORIGINS=*` and a cookie client (unit or boot test).

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.
- Manual check with two local hostnames (e.g. `/etc/hosts` entries behind a TLS proxy) is optional;
  note in the Outcome whether it was done.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/05-cookie-mode-spa.md, and follow
AGENTS.md. Phases 01, 02a, 10, 03, the MikroORM migration, 02b and 04 are done. Implement phase 05 as written: per-client cookie mode
(token_delivery, cookie_slug, allowed_origins with the registration rules), the token endpoint
setting __Host-at-<slug> and __Secure-rt-<slug> with the exact attributes and no tokens in the body,
refresh from the cookie, AccessTokenGuard choosing the cookie from Origin (no Referer fallback) and
requiring JSON for unsafe methods, POST /oauth/logout (per client and everywhere), CORS with
credentials and origins from the clients, and the AGENTS.md and README updates. Start with the e2e
test that signs into two cookie clients in one browser and rejects one client's cookie under the
other's Origin. Body-mode clients must behave exactly as before. Run build, typecheck, lint, unit
and e2e tests. Tick the checkboxes, write the Outcome section, and stop without committing. If a
task turns out wrong or impossible, stop and explain instead of improvising.
```

## Outcome

Done as written, under the new-project rule (no compatibility paths; body-mode clients are simply
the default `token_delivery = 'body'`).

- **Schema:** migration `20261205153753-cookie-token-delivery` adds `token_delivery`
  (`varchar(10)`, default `body`), `cookie_slug` (`varchar(20)`, unique constraint
  `oauth_clients_cookie_slug_unique`, added in its own `alterTable` because Kysely refuses a
  constraint on a column-altering builder) and `allowed_origins` (`text[]`, default `{}`).
  `migration:check` is clean; `up` / `down` / `up` was run on the dev database.
- **Registration rules:** `tokenDeliveryProblems` (unit tested, next to the other client
  registration problems): a cookie client is public, registered for `pkce`, has a slug matching
  `[a-z0-9-]{1,20}` and at least one origin; a body client has neither. `isRegistrableOrigin`
  accepts `https://host[:port]` or `http://localhost[:port]`, exactly as `URL.origin` writes it.
  Uniqueness of origins and slugs across cookie clients is checked by the CLI helper
  `assertNoCookieConflicts` (`ClientRepository.findCookieConflicts`, `$overlap`) inside the
  command's transaction; the slug also has the database constraint. CLI: `oauth:generate-client
  --token-delivery cookie --cookie-slug app --origin <origin>` (repeatable) and
  `oauth:client:update --token-delivery`, `--cookie-slug <slug|none>`, `--add-origin`,
  `--remove-origin`.
- **Token endpoint:** `TokenRequestService` authenticates the client first; for a cookie client the
  `Origin` must be one of its origins (403) and `refresh_token` falls back to
  `__Secure-rt-<slug>`. `TokenResponseService` answers body clients as before and cookie clients
  with `{ token_type, expires_in }`, setting both cookies (`TokenCookiesService`, exact attributes,
  `Max-Age` in whole seconds, a session cookie for a `NULL` lifetime). A new sign-in (not a refresh)
  revokes the family behind the browser's current access cookie for that client.
- **`AccessTokenGuard`:** a `Bearer` header wins; otherwise `Origin` → cookie client
  (`findCookieClientForOrigin`, `$contains`) → `__Host-at-<slug>` only; the token must belong to
  that client; unsafe methods need `Content-Type: application/json` (403). It sets
  `request.accessToken` and `request.cookieClient` for logout. `SameOriginMiddleware` was not
  reused: it compares with the API's own host, while here the origin must be the client's.
- **Logout:** `POST /oauth/logout` (204), guarded by `AccessTokenGuard`, so it works for body clients
  with their bearer token and for cookie clients from their origin. It revokes the token family
  (`revokeFamily`) or, with `?everywhere=1` (`LogoutQueryDto`), every token of the user
  (`AccessTokenRepository.revokeAllForUser`), and clears the client's cookies. Added to
  `STATELESS_ROUTES`.
- **CORS:** `credentials: true`; origins are `ALLOWED_ORIGINS` plus every active cookie client's,
  read at boot (`corsOrigins`, unit tested). Boot fails with `ALLOWED_ORIGINS=*` while a cookie
  client exists. The reason was not printed: `startInMain` logged under `bufferLogs` and exited
  before the buffer flushed. It now calls `Logger.flush()` first, so every failed boot prints why.
- **Differences from the plan:**
  - A foreign or unknown `Origin` on a cookie request is **401**, not 403: no cookie client is found
    for it, so the request has no credentials (the plan's "unknown one → 401" applies). The test
    "an `admin` cookie sent with `Origin: https://app.example.com` is refused" asserts this 401.
  - Logout reuses `AccessTokenGuard`, so the API's `Accept: application/json` rule and the JSON
    rule for cookie requests apply to it too.
  - Adding or changing a cookie client needs a restart for CORS (documented in AGENTS.md and the
    README).
- **Docs:** AGENTS.md documents the two forms of cookie authentication on API routes; the README has
  "SPAs: tokens in cookies" (registration, what the SPA does, the operations notes) and the new CLI
  options.
- **Tests:** `test/auth/cookie-mode.e2e-spec.ts` (8 tests: exact cookie attributes and empty body,
  two SPAs in one browser with cross-origin refusal, unregistered origin 403, JSON-only changes,
  refresh from the cookie, a new sign-in ending the previous session, per-SPA and `everywhere`
  logout, body-client logout), CLI tests for cookie clients and conflicts, unit specs for the
  helpers and the rewritten `AccessTokenGuard` spec. The authorize-in-browser steps are a shared
  test helper (`test/auth/authorize-in-browser.ts`).
- **Checks:** build, typecheck, lint, unit (378), e2e (153); a real boot answering CORS preflights
  for a cookie client's origin with credentials, and failing with the reason under
  `ALLOWED_ORIGINS=*`. The manual check with two local hostnames behind a TLS proxy was **not**
  done.
