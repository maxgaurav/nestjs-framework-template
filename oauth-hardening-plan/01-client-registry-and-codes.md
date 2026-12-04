# 01 — Client registry: redirect URIs, codes, PKCE

**Status: done.** Runs **before** the MikroORM migration (README, order).

Goal: an authorization code can only ever reach a redirect URI registered for its client, it
expires quickly, and redeeming it checks the client. This closes the PKCE code-theft takeover.

## Tasks

- [x] **Rename the touched repositories** (AGENTS.md): `ClientRepoService` →
      `src/repositories/client/client.repository.ts` (`ClientRepository`, the name the MikroORM plan
      uses),
      `AuthorizationChallengeRepoService` →
      `src/repositories/authorization-challenge/authorization-challenge.repository.ts`. Register and
      export them in `RepositoriesModule`. Separate commit, no behaviour change.
- [x] **Migration** `AddRedirectUrisToOauthClients`:
  - [x] `oauth_clients.redirect_uris text[] NOT NULL DEFAULT '{}'`;
  - [x] `oauth_clients.is_public boolean NOT NULL DEFAULT false`;
  - [x] `oauth_clients.secret` becomes nullable (public clients have none);
  - [x] `oauth_authorization_challenges.redirect_uri varchar NOT NULL DEFAULT ''` and
        `expires_at timestamptz NULL`;
  - [x] **`scopes text[] NOT NULL DEFAULT '{}'`** on `oauth_clients`, `oauth_access_tokens` and
        `oauth_authorization_challenges` (README decision 13). Not used yet: nothing reads or writes
        them in this phase.
  - [x] `down` reverses all of it.
- [x] **Model** `ClientModel`: `redirect_uris: string[]`, `is_public: boolean`, `secret: string | null`,
      `scopes: string[]` (`declare`). `AuthorizationChallengeModel`: `redirect_uri`, `expires_at`,
      `scopes`. `AccessTokenModel`: `scopes`.
- [x] **Authorize request check** (`AuthorizationDto`): a class-validator constraint (like
      `ClientIdExists`) that `redirect_url` is **exactly** one of the client's `redirect_uris`, and
      that the requested `grant_type` matches the client's `grant_type`. A failure renders the
      existing invalid-request page and **never redirects** (RFC 6749 §4.1.2.1).
- [x] **Codes:** on creation store `redirect_uri` and `expires_at = now + 10 minutes` (a constant
      in the repository, not configurable). `consumeCode` deletes the code and treats an expired
      one as not found.
- [x] **Code redemption:**
  - [x] `authorization-code` grant: if the token request carries `redirect_url` / `redirect_uri`,
        it must equal the code's `redirect_uri`.
  - [x] `pkce` grant: if the token request carries `client_id`, it must equal the code's client,
        and the client must be active and registered for `pkce`. (Required under the standard names
        in phase 04; optional here so existing apps keep working.)
- [x] **CLI:**
  - [x] `oauth:generate-client <name> <grantType>` gains `--redirect-uri <uri>` (repeatable) and
        `--public` (no secret; only for `pkce`). Also `--scope <scope>` (repeatable; added on request).
  - [x] New `oauth:client:update <clientId>` with `--add-redirect-uri`, `--remove-redirect-uri`
        (repeatable). Command + service, registered in `CliCommandsModule`. Also `--add-scope`,
        `--remove-scope`.
  - [x] Validate URIs: absolute, no fragment; `https` except `http://localhost` / `127.0.0.1` and
        custom schemes.
- [x] **Factories:** `clientFactory` takes `redirectUris` (default one test URI) so existing e2e
      flows keep passing.
- [x] **README:** update the "Create an OAuth client" example and the CLI table.

## Tests (e2e)

- [x] **Regression for the takeover:** authorize with a real `pkce` client, an attacker
      `redirect_url` and the attacker's `code_challenge` → invalid-request page, no code created,
      no redirect.
- [x] A registered URI works; a URI that differs only by a trailing slash, query or case is refused.
- [x] A client with no redirect URIs cannot start the flow.
- [x] `grant_type` that does not match the client's registration is refused.
- [x] An expired code (move `expires_at` into the past) is refused; a used code is refused.
- [x] `pkce` redemption with another client's `client_id` is refused.
- [x] `authorization-code` redemption with a different `redirect_uri` is refused.
- [x] CLI: `oauth:generate-client --redirect-uri … --public`, `oauth:client:update`.
- [x] New clients, codes and tokens get `scopes = []`; the API responses do not change.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass; existing auth e2e tests pass unchanged apart from the
  factory registering a redirect URI.
- `npm run app:command -- migration:run` then `migration:rollback` then `migration:run` works.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/01-client-registry-and-codes.md, and
follow AGENTS.md. Implement phase 01 exactly as written: rename the two touched repositories first
(no behaviour change), then the migration, models, the redirect-URI and grant-type check on the
authorization request, code expiry and redirect-URI binding, the client_id check on pkce
redemption, the CLI changes and the factory change. Add the scopes columns (README decision 13) without using
them. Write the e2e regression test for the
redirect-URI takeover FIRST and confirm it fails before the fix. Then add the other listed tests.
Keep existing behaviour for requests that use registered URIs. Run build, typecheck, lint, unit and
e2e tests, and the migration run/rollback/run check. Tick the checkboxes you completed, write the
Outcome section (what changed, anything that differed from the plan, test results), and stop
without committing. If a task turns out wrong or impossible, stop and explain instead of
improvising.
```

## Outcome

Run 2026-12-04 on `feature/oauth-hardening` (branched from `feature/migrate-mikro-orm`).

**Commits.** The repository rename (`ac77d11`), then the rest of the phase in one commit.

**What changed**

- Migration `20261204010426-AddRedirectUrisToOauthClients` (one transaction each way). `down`
  revokes public clients and gives them an empty secret before making `secret` required again
  (an empty `client_secret` never authenticates). `redirect_uri` on codes is `TEXT` (not varchar),
  `expires_at` is `DATE` (Sequelize's timestamptz), as in the other OAuth tables.
- Models: as planned (`declare`; `secret: string | null`).
- `RedirectUriRegisteredValidator` (`src/auth/validators/redirect-uri-registered/`) on
  `AuthorizationDto.redirect_url`: an exact match against `client.redirect_uris`. `@IsUrl` was
  removed from that field, because it refused native-app custom schemes; the exact match is
  stricter anyway. A failure renders the existing invalid-request page (400), never a redirect.
- **The `grant_type` check already existed:** `ClientIdExists` refuses a `grant_type` that is not
  the client's. Only a test was added.
- Codes: `AUTHORIZATION_CODE_LIFETIME_MS` (10 minutes) in `AuthorizationChallengeRepository`; codes
  store `redirect_uri` and `expires_at`. `consumeCode` deletes the code first, then treats an
  expired one as not found (so an expired code is burned). Codes from before the migration
  (`expires_at` NULL) expire 10 minutes after `created_at`.
- The redirector now redirects to the code's stored `redirect_uri`.
- Redemption: `authorization-code` compares `redirect_uri ?? redirect_url` with the code's when
  either is sent; `pkce` compares an optional `client_id` with the code's client and refuses a
  revoked client or one not registered for `pkce`. `AccessTokenDto` documents the new optional
  fields.
- Shared checks in `src/auth/helpers/`: `redirectUriProblem` (absolute, no fragment, `https`, `http`
  only on `localhost` / `127.0.0.1` / `[::1]`, custom schemes except `javascript:`, `data:`,
  `vbscript:`, `file:`, `blob:`, `about:`) and `clientRegistrationProblems` (adds: public only for
  `pkce`; scopes must be RFC 6749 scope tokens).
- CLI: `oauth:generate-client … [--redirect-uri <uri>]… [--public] [--scope <scope>]…` (logs
  `isPublic`, `redirectUris`, `scopes`; the secret is `null` for a public client; warns when a
  redirecting client has no URI). `oauth:client:update <clientId>` adds and removes URIs and
  scopes; it fails for an unknown or malformed id, or with nothing to change. Only added values are
  validated, so a value that no longer passes can still be removed.
- `ClientRepository.create(name, grantType, { redirectUris, isPublic, scopes })` and
  `updateRegistration(client, changes)`; lists are de-duplicated.
- `clientFactory(app, grantType, registration)` registers `TEST_REDIRECT_URI`
  (`http://localhost:4200/callback`) unless the registration says otherwise.
- README: client creation example, redirect URI rules, CLI table.

**Differences from the plan**

- Scope options on both commands (asked for during the phase); nothing reads scopes yet.
- `@IsUrl` replaced by the exact registered match (above).
- The grant-type check needed no code (above).
- `import type` is needed for type-only imports in files run by `app:command`
  (`scripts/register-ts.mjs` transpiles without type information, so a plain import of an interface
  fails at load time).

**Tests**

- The takeover regression test failed first (200 with the login form), then passed (400).
- New e2e: second registered URI (custom scheme) works; trailing slash, query, path case and
  `127.0.0.1` variants refused; client without URIs refused; grant-type mismatch refused; expired
  code refused and burned; code lifetime 10 minutes and bound to its URI; same `redirect_uri` /
  `redirect_url` accepted, a different one refused; used PKCE code refused; public PKCE client
  works with its own `client_id`; another client's `client_id` refused; empty scopes on clients,
  codes and tokens, no `scope(s)` in the token response. CLI services against the database
  (`test/cli/oauth-client.e2e-spec.ts`).
- Unit: `redirectUriProblem`, `clientRegistrationProblems`; three existing unit specs updated for
  the new repository arguments (intended contract change).
- `npm run build`, `typecheck`, `lint`: pass. `npm test`: 299 passed. `npm run test:e2e`: 84 passed.
- `migration:rollback --till 1` → `migration:run` works, including a rollback with a public client
  present (revoked, empty secret). Both commands were also run by hand.

## Upgrade note

Existing clients have no redirect URIs after the migration, so their authorization page answers 400
until they are registered. Before deploying:

```bash
npm run app:command -- oauth:client:update <clientId> --add-redirect-uri https://app.example.com/callback
```

Token requests may now send `redirect_uri` (authorization-code) and `client_id` (pkce); when sent,
they must match the code. Codes older than 10 minutes stop working at deploy.
