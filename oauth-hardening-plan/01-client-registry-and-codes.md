# 01 — Client registry: redirect URIs, codes, PKCE

**Status: not started.** Runs **before** the MikroORM migration (README, order).

Goal: an authorization code can only ever reach a redirect URI registered for its client, it
expires quickly, and redeeming it checks the client. This closes the PKCE code-theft takeover.

## Tasks

- [ ] **Rename the touched repositories** (AGENTS.md): `ClientRepoService` →
      `src/repositories/client/client.repository.ts` (`ClientRepository`, the name the MikroORM plan
      uses),
      `AuthorizationChallengeRepoService` →
      `src/repositories/authorization-challenge/authorization-challenge.repository.ts`. Register and
      export them in `RepositoriesModule`. Separate commit, no behaviour change.
- [ ] **Migration** `AddRedirectUrisToOauthClients`:
  - [ ] `oauth_clients.redirect_uris text[] NOT NULL DEFAULT '{}'`;
  - [ ] `oauth_clients.is_public boolean NOT NULL DEFAULT false`;
  - [ ] `oauth_clients.secret` becomes nullable (public clients have none);
  - [ ] `oauth_authorization_challenges.redirect_uri varchar NOT NULL DEFAULT ''` and
        `expires_at timestamptz NULL`;
  - [ ] **`scopes text[] NOT NULL DEFAULT '{}'`** on `oauth_clients`, `oauth_access_tokens` and
        `oauth_authorization_challenges` (README decision 13). Not used yet: nothing reads or writes
        them in this phase.
  - [ ] `down` reverses all of it.
- [ ] **Model** `ClientModel`: `redirect_uris: string[]`, `is_public: boolean`, `secret: string | null`,
      `scopes: string[]` (`declare`). `AuthorizationChallengeModel`: `redirect_uri`, `expires_at`,
      `scopes`. `AccessTokenModel`: `scopes`.
- [ ] **Authorize request check** (`AuthorizationDto`): a class-validator constraint (like
      `ClientIdExists`) that `redirect_url` is **exactly** one of the client's `redirect_uris`, and
      that the requested `grant_type` matches the client's `grant_type`. A failure renders the
      existing invalid-request page and **never redirects** (RFC 6749 §4.1.2.1).
- [ ] **Codes:** on creation store `redirect_uri` and `expires_at = now + 10 minutes` (a constant
      in the repository, not configurable). `consumeCode` deletes the code and treats an expired
      one as not found.
- [ ] **Code redemption:**
  - [ ] `authorization-code` grant: if the token request carries `redirect_url` / `redirect_uri`,
        it must equal the code's `redirect_uri`.
  - [ ] `pkce` grant: if the token request carries `client_id`, it must equal the code's client,
        and the client must be active and registered for `pkce`. (Required under the standard names
        in phase 04; optional here so existing apps keep working.)
- [ ] **CLI:**
  - [ ] `oauth:generate-client <name> <grantType>` gains `--redirect-uri <uri>` (repeatable) and
        `--public` (no secret; only for `pkce`).
  - [ ] New `oauth:client:update <clientId>` with `--add-redirect-uri`, `--remove-redirect-uri`
        (repeatable). Command + service, registered in `CliCommandsModule`.
  - [ ] Validate URIs: absolute, no fragment; `https` except `http://localhost` / `127.0.0.1` and
        custom schemes.
- [ ] **Factories:** `clientFactory` takes `redirectUris` (default one test URI) so existing e2e
      flows keep passing.
- [ ] **README:** update the "Create an OAuth client" example and the CLI table.

## Tests (e2e)

- [ ] **Regression for the takeover:** authorize with a real `pkce` client, an attacker
      `redirect_url` and the attacker's `code_challenge` → invalid-request page, no code created,
      no redirect.
- [ ] A registered URI works; a URI that differs only by a trailing slash, query or case is refused.
- [ ] A client with no redirect URIs cannot start the flow.
- [ ] `grant_type` that does not match the client's registration is refused.
- [ ] An expired code (move `expires_at` into the past) is refused; a used code is refused.
- [ ] `pkce` redemption with another client's `client_id` is refused.
- [ ] `authorization-code` redemption with a different `redirect_uri` is refused.
- [ ] CLI: `oauth:generate-client --redirect-uri … --public`, `oauth:client:update`.
- [ ] New clients, codes and tokens get `scopes = []`; the API responses do not change.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass; existing auth e2e tests pass unchanged apart from the
  factory registering a redirect URI.
- `npm run app:command -- migration:run` then `migration:rollback` then `migration:run` works.

## Upgrade note (fill in for the release)

Existing clients have no redirect URIs after the migration. Register them before deploying:
`npm run app:command -- oauth:client:update <clientId> --add-redirect-uri https://app.example.com/callback`.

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

_Not run yet._
