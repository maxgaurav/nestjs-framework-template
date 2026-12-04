# 05 — Cookie mode for SPAs, one session per SPA

**Status: not started.** Runs **after** the MikroORM migration (README, order).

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

- [ ] **Migration** on `oauth_clients`:
  - [ ] `token_delivery varchar NOT NULL DEFAULT 'body'` (`body` | `cookie`);
  - [ ] `cookie_slug varchar NULL UNIQUE` (`[a-z0-9-]{1,20}`), required when `token_delivery =
        'cookie'`;
  - [ ] `allowed_origins text[] NOT NULL DEFAULT '{}'`.
- [ ] **Registration rules** (repository + CLI validation): cookie mode only for public clients on
      the code + PKCE flow; at least one origin; each origin is `https://host[:port]` (or
      `http://localhost:port`), with no path; **an origin may belong to only one cookie client**.
      CLI options: `--token-delivery`, `--cookie-slug`, `--add-origin` / `--remove-origin`.
- [ ] **Token endpoint for cookie clients:**
  - [ ] the request `Origin` must be one of the client's `allowed_origins` (403 otherwise);
  - [ ] answer `{ token_type, expires_in }` with no tokens in the body, and set:
        `__Host-at-<slug>`: `HttpOnly; Secure; SameSite=Strict; Path=/`, no `Domain`,
        `Max-Age` = access lifetime (session cookie when `NULL`);
        `__Secure-rt-<slug>`: `HttpOnly; Secure; SameSite=Strict; Path=/oauth/token`, no `Domain`,
        `Max-Age` = refresh lifetime;
  - [ ] `refresh_token` grant reads the refresh token from `__Secure-rt-<slug>` when the body has
        none; rotation and the grace window from phase 02b apply;
  - [ ] a new sign-in revokes the token pair the browser's existing cookie for that client points
        to.
- [ ] **`AccessTokenGuard`:**
  - [ ] an `Authorization` header wins;
  - [ ] otherwise map `Origin` → cookie client → read only `__Host-at-<slug>`; no `Origin` or an
        unknown one → 401 (**no `Referer` fallback**);
  - [ ] the token row's client must be that client;
  - [ ] for cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE`, require
        `Content-Type: application/json` (forces a CORS preflight). Reuse the origin logic of
        `SameOriginMiddleware` where it fits.
- [ ] **`POST /oauth/logout`:** for cookie clients, revoke the token family behind the client's
      cookie and clear both cookies (`Max-Age=0`); for body clients, revoke the bearer token sent.
      Origin-checked. Plus `POST /oauth/logout?everywhere=1`: revoke every token of the user.
- [ ] **CORS:** `credentials: true`; allowed origins = `ALLOWED_ORIGINS` plus every active cookie
      client's `allowed_origins`, read at boot. Boot fails when `ALLOWED_ORIGINS` is `*` and any
      cookie client exists. (Adding a client then needs a restart; note it in AGENTS.md.)
- [ ] **`STATELESS_ROUTES`:** add `oauth/logout`.
- [ ] **AGENTS.md:** update "Cookie authentication on an API route" with cookie-mode tokens as the
      second documented case: per-client cookies, Origin → client, JSON-only unsafe methods, no
      Referer fallback.
- [ ] **README:** how to register a cookie client and what the SPA does (`credentials: 'include'`,
      `GET /api/v1/me` on start-up, one in-flight refresh on 401, retry once).
- [ ] **Operations note (README):** deploy SPAs on subdomains of the API's registrable domain;
      preview builds on shared hosts (`*.vercel.app`, `*.netlify.app`) use body mode; audit DNS for
      dangling CNAMEs; local development proxies `/api` and `/oauth` through the SPA dev server.

## Tests (e2e)

- [ ] Cookie client full flow: tokens absent from the body, both cookies set with the exact
      attributes.
- [ ] **Two clients in one browser:** sign in on `app` and `admin`; both sessions work at once.
- [ ] An `admin` cookie sent with `Origin: https://app.example.com` is refused.
- [ ] Token request from an origin not registered for the client → 403.
- [ ] Cookie-authenticated `POST` with `Content-Type: text/plain` or a foreign `Origin` → 403.
- [ ] Refresh from the cookie rotates and resets both cookies.
- [ ] Logout on `app` leaves `admin` signed in; `everywhere` signs out both.
- [ ] Body-mode clients behave exactly as before.
- [ ] Boot fails with `ALLOWED_ORIGINS=*` and a cookie client (unit or boot test).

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

_Not run yet._
