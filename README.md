# NestJS Framework Template

A NestJS 12 application template: versioned JSON API with OAuth 2 (authorization code, PKCE,
refresh; password grant deprecated, see below), server-rendered Twig pages for the web login
flow, MikroORM on PostgreSQL, mail, file storage, a CLI, and an end-to-end test setup with one
rolled-back transaction per test.

## Stack

| Area                     | Choice                                                                    |
| ------------------------ | ------------------------------------------------------------------------- |
| Runtime                  | Node.js 26 (`.nvmrc`), native ES modules                                  |
| Framework                | NestJS 12 (Express 5)                                                     |
| Language                 | TypeScript, fully strict; built with TypeScript 7 (`tsgo`)                |
| Database                 | PostgreSQL via MikroORM 7; hand-written migrations with Kysely's schema builder |
| Views and mail templates | Twig 3                                                                    |
| Mail                     | `@nestjs/mail` (SMTP, log, in-memory transports)                          |
| File storage             | `@nestjs/storage` (local folders or any S3-compatible bucket)             |
| MFA and passkeys         | `@nestjs/authentication` (`MfaService`, `PasskeyService` as checkers)     |
| CLI                      | `nest-commander`                                                          |
| Tests                    | Vitest (unit + e2e against a real database)                               |
| Lint / format            | oxlint (type-aware) / Prettier                                            |

## Getting started

```bash
nvm use                                        # Node 26
npm ci
cp .env.example .env                           # then set the DB_* values
npm run app:command -- app:generate-secret     # APP_SECRET (required at boot)
npm run app:command -- app:generate-secret --mfa  # MFA_ENCRYPTION_KEY (required at boot)
npm run app:command -- oauth:generate-keys     # RS512 key pair (4096-bit RSA) for bearer tokens (required at boot)
npm run app:command -- database:create
npm run app:command -- migration:run
npm run start:dev
```

The app listens on `APP_PORT` (default 3000). API documentation: `/api-documentation/v1`.
Health: `/health`.

Create an OAuth client for your app:

```bash
npm run app:command -- oauth:generate-client "My SPA" pkce --public \
  --redirect-uri https://app.example.com/callback \
  --redirect-uri http://localhost:4200/callback
```

An authorization code is only ever sent to a redirect URI registered for the client, compared
exactly (no prefix, trailing slash or query variants). Register every URI the app uses: `https`,
`http` only on `localhost` / `127.0.0.1` / `[::1]`, or a custom scheme for native apps
(`com.example.app:/callback`). `--public` creates a client without a secret (SPAs and native apps;
`pkce` only). `--scope <scope>` (repeatable) records scopes, which are not enforced yet. Change a
client's URIs and scopes later with `oauth:client:update`.

The client secret is printed once, on creation (or by `oauth:client:update <id> --rotate-secret`):
only its hash is stored.

> **The `password` grant is deprecated.** It is kept only for apps migrating from older codebases
> to this template; it stays, but deprecated (no new features). Create `pkce` (or `authorization-code`) clients for new
> apps; sign-in methods added to the authorization page (SSO, passkeys, MFA) never apply to it.

### Signing users in

The server speaks standard OAuth 2.0, so client libraries (AppAuth, oidc-client-ts,
expo-auth-session) work unchanged:

1. **Authorize:** send the browser to `GET /oauth/authorization?response_type=code&client_id=…&redirect_uri=…&state=…&code_challenge=…&code_challenge_method=S256`.
   PKCE is required for public clients and accepted from confidential ones; only `S256`. An
   unknown client or unregistered redirect URI gets an error page; any other problem goes back to
   the redirect URI as `?error=…&error_description=…&state=…` (RFC 6749 §4.1.2.1).
2. **Callback:** the user signs in on the authorization page and comes back with `?code=…&state=…`.
3. **Token:** `POST /oauth/token` (form-urlencoded or JSON) with `grant_type=authorization_code`,
   `code`, `redirect_uri`, `client_id` and `code_verifier`. A confidential client authenticates
   with HTTP Basic or `client_secret` in the body (not both).
4. **Refresh:** `grant_type=refresh_token` with `refresh_token` and the same client
   authentication (a public client sends its `client_id`). Each refresh rotates the token.

Responses carry `access_token`, `token_type: "Bearer"`, `expires_in` (left out when the token
never expires) and `refresh_token`, plus `expires_at` and `type`. Errors are RFC 6749 §5.2
`{ error, error_description }` (400, or 401 `invalid_client`). API routes answer 401 with
`WWW-Authenticate: Bearer` (RFC 6750). The deprecated `password` grant
(`grant_type=password`, `client_id`, `client_secret`, `email`, `password`) answers as before:
422 with a validation array. It refuses users with two-factor authentication and clients that
require it (400 `invalid_grant`): it has no second step.

### Two-factor authentication and passkeys

Both live on the authorization page, so every client gets them.

- **Authenticator app (TOTP) and recovery codes.** After the password, a user with an
  authenticator enters a code (or a recovery code, each usable once) on
  `/oauth/authorization/mfa`. Five wrong codes in 15 minutes lock the account's codes for the
  rest of the window. A client registered with `--require-mfa` sends users without an
  authenticator through setting one up on the page, then shows their recovery codes once.
- **Passkeys.** "Sign in with a passkey" on the login page (`public/js/passkey-sign-in.js`). A
  passkey checks the user on the device (PIN or biometrics), so it counts as both factors and
  skips the MFA step, also for `--require-mfa` clients.
- **Account API** (bearer token): `GET/POST/DELETE /api/v1/me/mfa`, `POST /api/v1/me/mfa/confirm`
  (returns the first recovery codes), `POST /api/v1/me/mfa/recovery-codes`,
  `GET/POST /api/v1/me/passkeys`, `POST /api/v1/me/passkeys/options`,
  `DELETE /api/v1/me/passkeys/:passkeyId`. Turning MFA off and new recovery codes need a current
  code; so does adding a passkey while MFA is on.
- **Configuration:** `MFA_ENCRYPTION_KEY` encrypts the authenticator secrets
  (`app:generate-secret --mfa`; `--mfa --force` rotates it and keeps the old key in
  `MFA_PREVIOUS_ENCRYPTION_KEYS`). Passkeys belong to the authorization server's host
  (`PASSKEY_RP_ID`, default the host of `APP_URL`). For SPAs on subdomains that register passkeys
  through the account API, set `PASSKEY_RP_ID` to the parent domain and list every origin in
  `PASSKEY_ORIGINS`.
- MFA and passkey checks come from `@nestjs/authentication` (`MfaService`, `PasskeyService`), with
  our database as their storage. Its guard and sessions are not used, so its boot warning "no
  credential provider is registered" is expected and harmless.

### Sign-in links and silent login

- **"Email me a sign-in link"** on the login page mails a link (`MagicLinkMail`,
  `views/emails/magic-link.twig`) that works once, for 15 minutes, and only in the browser that
  asked for it: the link's id is kept in that browser's session, so a link opened elsewhere (a
  phone, a mail scanner) is refused and stays usable. An email without an account gets the same
  page and no mail. It is rate limited like the password step and ends like it: the MFA step for
  users with an authenticator, then the code.
- **Silent login:** a client registered with `--allow-silent-login` skips the login form when the
  browser is already signed in to the authorization server; the code comes back at once. A
  sign-in without a second factor still gets the MFA step when the user or the client needs it.
  `prompt=login` on the authorization request shows the form anyway. Leave it off for admin
  clients.

### SPAs: tokens in cookies

An SPA on a subdomain of the API (`app.example.com` with the API on `api.example.com`) can keep
its tokens in `HttpOnly` cookies that JavaScript never sees. Register it as a public PKCE client in
cookie mode:

```bash
npm run app:command -- oauth:generate-client "Web app" pkce --public \
  --redirect-uri https://app.example.com/callback \
  --token-delivery cookie --cookie-slug app --origin https://app.example.com
```

The slug names its cookies (`__Host-at-app`, `__Secure-rt-app`). Each origin belongs to one cookie
client, so `app` and `admin` keep separate sessions in one browser. **Restart the API after adding
or changing a cookie client**: CORS reads their origins at boot. `ALLOWED_ORIGINS` must list
origins explicitly (boot fails on `*` while a cookie client exists).

What the SPA does:

- Sign in with the standard flow (PKCE). The token request is a `fetch` with
  `credentials: 'include'`; the response holds only `token_type` and `expires_in`, and the
  tokens arrive as cookies.
- Every API call uses `credentials: 'include'`, `Accept: application/json`, and for changes
  `Content-Type: application/json`. On start-up, call an endpoint such as `GET /api/v1/me` to
  learn whether a session exists.
- On a 401, make **one** in-flight refresh (`POST /oauth/token`,
  `grant_type=refresh_token&client_id=…`; the refresh token comes from its cookie), then retry the
  request once.
- Sign out with `POST /oauth/logout` (`?everywhere=1` signs the user out of every app).

Operations:

- Deploy SPAs on subdomains of the API's registrable domain. Preview builds on shared hosts
  (`*.vercel.app`, `*.netlify.app`) cannot share cookies with the API: register them as body-mode
  clients.
- Audit DNS for dangling CNAMEs: a taken-over subdomain is same-site with the API.
- In local development, proxy `/api` and `/oauth` through the SPA dev server, so the browser sees
  one origin.

### Native and desktop apps

Native apps sign in through the **system browser** with code + PKCE (RFC 8252), never an
embedded webview: they get every sign-in method of the authorization page (passkeys, MFA), and the
browser's existing session.

- **Browser:** iOS `ASWebAuthenticationSession`, Android Custom Tabs; desktop apps open the
  system browser and listen on a loopback port.
- **Client:** public, no secret (`--public`, grant `pkce`); tokens in the response body
  (`token_delivery: body`, the default), stored in the Keychain / Keystore.
- **Redirect URI:** a custom scheme (`com.example.app:/oauth/callback`), a claimed HTTPS link
  (Universal Link / App Link), or for desktop apps a loopback IP:
  `http://127.0.0.1/callback` or `http://[::1]/callback`. For loopback IPs the port is ignored
  when matching (RFC 8252 §7.3), so the app can listen on any free port; every other URI, and
  `localhost`, must match exactly.

  ```bash
  npm run app:command -- oauth:generate-client "Mobile app" pkce --public \
    --redirect-uri com.example.app:/oauth/callback
  npm run app:command -- oauth:generate-client "Desktop app" pkce --public \
    --redirect-uri http://127.0.0.1/oauth/callback
  ```

- **Libraries:** AppAuth (iOS, Android), expo-auth-session (React Native). They speak the
  standard flow described above unchanged.

### Rotating the token signing keys

Bearer tokens are RS512, signed with a 4096-bit RSA key; each token names its key (`kid`).

1. `npm run app:command -- oauth:generate-keys --rotate`: a new pair replaces the current one, and
   the old public key is kept in `storage/previous-public-key.pem`.
2. Restart (or deploy) the app. New tokens use the new key; tokens signed with the old one keep
   working.
3. Once those tokens no longer matter (they expired, or signing in again is acceptable), run
   `npm run app:command -- oauth:keys:drop-previous` and restart. Tokens with no expiry
   (`expirationTime*` set to `null`) depend on the old key until it is dropped.

One rotation at a time: `--rotate` refuses while a previous key is still kept.

### Password hashing and rate limits

Passwords are hashed with argon2id (`node:crypto`). `ARGON2_MEMORY_KIB`, `ARGON2_PASSES` and
`ARGON2_PARALLELISM` default to RFC 9106's 64 MiB / 3 / 4, and the app refuses to boot below
19 MiB / 2 passes. `PASSWORD_HASH_CONCURRENCY` caps hashes computed at once per process.
Sign-in endpoints are rate limited with `RATE_LIMIT_*` (`<requests>/<seconds>`, see
`.env.example`).

## Scripts

| Script                                  | What it does                                                     |
| --------------------------------------- | ---------------------------------------------------------------- |
| `npm run build`                         | Compile to `dist/` with TypeScript 7 (well under a second)       |
| `npm run start:dev`                     | Compile in watch mode and restart the app on change              |
| `npm run start:prod`                    | Run the compiled app (`dist/main.js`)                            |
| `npm run typecheck`                     | Type-check `src` and `test`                                      |
| `npm run lint` / `lint:fix`             | oxlint                                                           |
| `npm run format` / `format:check`       | Prettier                                                         |
| `npm test`                              | Unit tests                                                       |
| `npm run test:e2e`                      | E2E tests (needs the database from `.env`)                       |
| `npm run test:cov`                      | Unit tests with coverage                                         |
| `npm run app:command -- <command>`      | Run a CLI command from `src` (no build, `dist/` untouched)       |
| `npm run tinker`                        | REPL with every provider, from `src` (`await get(MailService)…`) |

## Running with pm2 (zero-downtime reload)

`ecosystem.config.cjs` runs `dist/main.js` in pm2 cluster mode (`PM2_INSTANCES`, default one per CPU).

```bash
npm run build && pm2 start ecosystem.config.cjs --env production   # first start
npm run build && pm2 reload ecosystem.config.cjs --env production  # every deploy
```

`pm2 reload` replaces the workers one at a time: a new worker boots from the fresh `dist/` and gets
traffic only after it sends `ready` (after `app.listen`). Then the old worker gets SIGINT, finishes its
in-flight requests, answers them with `Connection: close` so clients reconnect to the new workers,
and exits (at most `kill_timeout`, 30 s). `pm2 restart` stops every worker at once: use `reload`.
Under pm2 keep the app's own cluster off (`CLUSTER_ENABLE=false`, set by the ecosystem file).
`/health` answers 503 while a worker shuts down.

## CLI commands

Run with `npm run app:command -- <command>`; `--help` lists them all.

| Command                                                                 | Purpose                                                                                                                |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `app:generate-secret [--show] [--force] [--mfa]`                        | Generate `APP_SECRET` (or `MFA_ENCRYPTION_KEY` with `--mfa`) into the env file. Replacing `APP_SECRET` logs out every session and invalidates values encrypted with it; replacing the MFA key keeps the old one for reading |
| `oauth:generate-keys [--rotate \| --force]`                             | Generate the RS512 key pair (4096-bit) in `storage/`. `--rotate` keeps issued tokens valid; `--force` invalidates them |
| `oauth:keys:drop-previous`                                              | Delete the public key kept by `--rotate`; tokens it signed stop working after a restart                                |
| `oauth:generate-client <name> <grantType>`                              | Create an OAuth client (`authorization-code`, `pkce`; `password` deprecated). `--redirect-uri`, `--scope` (repeatable), `--public`, `--access-ttl` / `--refresh-ttl <seconds\|none>`, `--token-delivery body\|cookie`, `--cookie-slug`, `--origin` (repeatable), `--require-mfa`, `--allow-silent-login` |
| `oauth:client:update <clientId>`                                        | `--add-redirect-uri`, `--remove-redirect-uri`, `--add-scope`, `--remove-scope` (repeatable); `--access-ttl` / `--refresh-ttl`; `--token-delivery`, `--cookie-slug`, `--add-origin` / `--remove-origin`; `--require-mfa on\|off`, `--allow-silent-login on\|off`; `--rotate-secret` |
| `database:create` / `database:drop`                                     | Create or drop the configured database                                                                                 |
| `migration:make <name>`                                                 | Create an empty migration in `src/databases/migrations/` to write by hand                                              |
| `migration:run` / `migration:rollback [--till N]` / `migration:refresh` | Apply, roll back or re-run migrations                                                                                  |
| `migration:status`                                                      | List migrations as up, pending or missing                                                                              |
| `route:list`                                                            | Print the registered HTTP routes                                                                                       |
| `seeder:seed --all`                                                     | Run the seeders                                                                                                        |

## Configuration

All settings come from environment variables, documented in [`.env.example`](./.env.example) and
loaded by `src/environment/configs/`. Required: `APP_SECRET`, `MFA_ENCRYPTION_KEY` and the JWT
keys in `storage/` (all generated by the commands above), and a valid `MAIL_FROM_ADDRESS`. Set `OVERRIDE_ENV=x` to
load `.env.x` instead of `.env`.

## Project conventions

[`AGENTS.md`](./AGENTS.md) is the working guide for this codebase (for people and coding agents):
layout, API vs web controllers, DTOs, auth, transactions, events, mail, storage, CLI, strict
TypeScript rules and the testing strategy.

## Editor setup

- The IDE uses TypeScript 6 from `node_modules` (same `tsconfig.json`). For TypeScript 7 in VS Code,
  install the "TypeScript (Native Preview)" extension.
- Linting: install the oxc extension for oxlint; formatting: Prettier.

## License

UNLICENSED (private template).
