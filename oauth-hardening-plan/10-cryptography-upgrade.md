# 10 — Cryptography upgrade: RSA 4096 / RS512, argon2id, AES-GCM

**Status: done.** Runs **before** the MikroORM migration, right after phase 02a (README,
order). It only needs phase 02a (hashed client secrets).

Goal: stronger algorithms everywhere the server signs, hashes or encrypts, without logging everyone
out at once.

| Where | Today | After |
| ----- | ----- | ----- |
| Bearer token signing (`JwtTokenManagerService`, `oauth:generate-keys`) | RSA 2048, `RS256` | **RSA 4096, `RS512`**, `kid` header, previous key kept for verification |
| Password hashing (`HashEncryptService.createHash` / `checkHash`) | bcrypt, cost 10 (native `bcrypt` package, truncates at 72 bytes) | **argon2id** from `node:crypto` (no dependency), RFC 9106 parameters; bcrypt hashes upgraded on next sign-in |
| Encryption (`HashEncryptService.encrypt` / `decrypt`) | **AES-256-CTR with a fixed IV** (`APP_ENCRYPT_HEX_KEY`, default `1bce5155bf46c13c`), key from scrypt with the fixed salt `'salt'`, no integrity check | **AES-256-GCM**, random 96-bit IV per message, 128-bit tag, key from HKDF-SHA-512 over `APP_SECRET` |
| Client secrets (phase 02a) | – | SHA-512, constant-time compare |
| Storage signing key (`src/environment/configs/storage.ts`) | SHA-256 over `APP_SECRET` | HKDF-SHA-512; HMAC algorithm raised if `@nestjs/storage` allows it |
| PKCE | `S256` (spec) and legacy `sha512` | **Unchanged**: `S256` is fixed by RFC 7636 |

Why the encryption change matters: the login form carries the authorization request encrypted with
it (`token`). With CTR, a fixed IV and no integrity check, two tokens leak information about each
other, and flipping bits in a token changes what it decrypts to (for example `redirect_url`) without
being detected.

## Tasks

### RSA 4096 and RS512

- [x] `oauth:generate-keys`: `modulusLength: 4096`.
- [x] `oauth:generate-keys --rotate`: move the current pair to `storage/previous-private-key.pem` /
      `previous-public-key.pem`, then generate a new pair. `--force` keeps its meaning (replace
      without keeping the old key).
- [x] New `oauth:keys:drop-previous`: delete the previous pair; tokens it signed stop working.
- [x] `JwtTokenManagerService` / signing: sign with `RS512` and a `kid` header (base64url SHA-256
      thumbprint of the public key).
- [x] Verification picks the key by `kid` (no `kid` = previous key): the current key accepts only
      `RS512`; the previous key accepts only the algorithm it was used with (`RS256` for the
      existing 2048-bit key). Never `none`, never HMAC.
- [x] Boot fails if the current public key is under 4096 bits **in production**, with the command
      to fix it; logs a warning otherwise.
- [x] README: key rotation steps (rotate → wait for tokens to expire or accept re-login → drop
      previous). Note that `NULL`-lifetime tokens keep the previous key needed until it is dropped.

### argon2id for passwords

- [x] `PasswordHasherService` (or inside `HashEncryptService`, matching the repo pattern) using
      `crypto.argon2('argon2id', …)` from `node:crypto` (available in Node 26; checked 2026-12-04:
      64 MiB / t=3 / p=4 takes about 60 ms).
- [x] Parameters from a config loader (`src/environment/configs/`), defaults = RFC 9106 second
      recommended option: memory 64 MiB, passes 3, parallelism 4, 16-byte random salt, 32-byte tag.
      Enforce minimums (OWASP: 19 MiB, t=2) at boot. Tests may use lower values through an explicit
      test-only setting in `test/e2e-env.ts`; the minimums apply everywhere else.
- [x] Store the standard PHC string: `$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>` (unpadded
      base64). Small encoder/decoder with unit tests; compare with `crypto.timingSafeEqual`.
- [x] `checkHash`: `$argon2id$` → argon2 verify; `$2a$` / `$2b$` / `$2y$` → bcrypt verify.
- [x] **Upgrade on sign-in:** when a password checks out and the hash is bcrypt, or argon2 with
      weaker parameters than the config, rehash with the current parameters and save it through
      `UserRepository` (`AuthService.validateForPassword`).
- [x] **Limit concurrent hashing** per process (a small semaphore, default 4), so a burst of sign-ins
      cannot take 64 MiB each without bound. Works with the phase 02a rate limits.
- [x] Seeders and `userFactory` hash with argon2id.
- [x] **Removing bcrypt later:** document the check (`SELECT count(*) FROM users WHERE password LIKE
      '$2%'` = 0 in every deployment, or force a password reset for the rest), then uninstall
      `bcrypt` / `@types/bcrypt` and its `allowScripts` entry. Not part of this phase.

### AES-256-GCM for encryption

- [x] `encrypt`: random 12-byte IV per call, AES-256-GCM, 16-byte tag; output
      `v2.<base64url(iv | tag | ciphertext)>`.
- [x] Key: HKDF-SHA-512 over `APP_SECRET` with a fixed salt and `info = 'hash-encrypt:v2'`
      (`crypto.hkdf`), derived once at boot.
- [x] `decrypt`: only `v2.` values; a wrong tag or format throws, and callers map it to the same
      422 as today (`AuthorizationLoginStrategy.decryptToken`).
- [x] Put an issue time in the authorization form token and refuse tokens older than 30 minutes.
- [x] ~~Keep the old CTR decryption as `decryptLegacyCtr()`, marked `@deprecated`, for projects built
      on the template that stored values encrypted with it, so they can re-encrypt. The template
      itself does not call it. `APP_ENCRYPT_HEX_KEY` is read only by that method; document its
      removal.~~ Dropped: the template is a starting point for new projects (see Outcome).
- [x] Deploy note: login pages open during the deploy fail once and the user restarts sign-in
      (the form token format changes).

### Other hashes

- [x] Client secrets: SHA-512 (phase 02a uses it already; check).
- [x] Storage signing key: derive with HKDF-SHA-512 instead of SHA-256. Check which HMAC
      `@nestjs/storage` signs links with and raise it to SHA-512 if it is an option. Existing signed
      links stop working after deploy (they are short-lived); note it.

### Docs

- [x] AGENTS.md "Security / cryptography" notes: argon2id from `node:crypto` for passwords, never
      bcrypt for new code; AES-256-GCM with a random IV, never a fixed IV or CTR; RS512 with 4096-bit
      keys; derive keys with HKDF, never a fixed salt.
- [x] README: `oauth:generate-keys --rotate`, `oauth:keys:drop-previous`, the argon2 config
      variables.

## Tests

- [x] e2e: issued tokens have `alg: RS512` and a `kid`; a token signed with the previous RS256 key
      still works after `--rotate`; after `drop-previous` it is refused.
- [x] e2e: tokens with `alg: none`, `HS256` (signed with the public key) or `RS256` under the current
      key are refused.
- [x] e2e: a user with a bcrypt hash signs in, and the stored hash is now `$argon2id$`; a wrong
      password does not rehash.
- [x] e2e: a tampered authorization form token (one flipped byte) → 422, no redirect; a token older
      than 30 minutes → 422.
- [x] Unit: PHC encode/decode round trip; parameter minimums enforced (checked at boot, see
      Outcome); GCM round trip and tamper detection; HKDF key derivation is stable for one secret.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.
- `npm run app:command -- oauth:generate-keys --rotate` then the app boots and verifies old tokens.

## Prompt

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/10-cryptography-upgrade.md, and follow
AGENTS.md. Phases 01 and 02a are done. Implement phase 10 as written: RSA 4096 with RS512 and kid, key
rotation keeping the previous key for verification only with its own algorithm; argon2id from
node:crypto with RFC 9106 parameters from config, PHC strings, bcrypt hashes upgraded on sign-in,
and a concurrency limit; AES-256-GCM with a random IV and an HKDF-SHA-512 key, a 30-minute limit on
the authorization form token, and the deprecated decryptLegacyCtr for derived projects; SHA-512 /
HKDF for the remaining hashes. Write the tampered-form-token e2e test first and confirm it fails
before the change. Add every listed test. Do not uninstall bcrypt. Run build, typecheck, lint, unit
and e2e tests, and the key rotation check. Tick the checkboxes, write the Outcome section, and stop
without committing. If a task turns out wrong or impossible, stop and explain instead of
improvising.
```

## Outcome

### Part 1: AES-256-GCM (2026-12-04, committed)

- `HashEncryptService.encrypt(value, { ttlMs? })`: AES-256-GCM, random 12-byte IV, 16-byte tag,
  `v2.<base64url(iv | tag | ciphertext)>`. The plaintext is a small envelope `{ d, exp? }`, so an
  expiry is checked inside `decrypt` (it cannot be removed without breaking the tag).
- Key: `deriveEncryptionKey(APP_SECRET)` = HKDF-SHA-512 (salt `nestjs-template:hash-encrypt`, info
  `hash-encrypt:v2`), derived at boot.
- `decrypt` accepts only `v2.` values and rejects a changed, truncated, malformed or expired one.
- The authorization form token expires after `AUTHORIZATION_FORM_TOKEN_TTL_MS` (30 minutes).
- `decryptLegacyCtr` (`@deprecated`) keeps the old CTR decryption for derived projects; the
  template never calls it, and only it reads `APP_ENCRYPT_HEX_KEY`.
- **Difference from the plan:** a refused form token on the login step does not answer 422 to a
  browser. The web flow's error handling sends the user back to the password step (302 to its own
  page), as it already did for other invalid input. The tests assert what matters: no redirect to
  the client and no code. JSON clients still get 422 from `decryptToken`.
- The tampered-token test failed first: under CTR, flipping one bit inside `state` signed in and
  redirected to the client with a code and the changed state.
- Deploy note: login pages open during the deploy fail once (the old token format is refused), and
  the user restarts sign-in.
- Checks: build, typecheck, lint pass; `npm test` 313 passed; `npm run test:e2e` 95 passed.

### Part 2: argon2id (2026-12-04, committed)

- `HashEncryptService.createHash`: argon2id from `node:crypto` (`crypto.argon2`), 16-byte random
  salt, 32-byte tag, stored as a standard PHC string (`src/auth/helpers/argon2-phc/`).
- Parameters from `passwordHashingConfig` (`ARGON2_MEMORY_KIB`, `ARGON2_PASSES`,
  `ARGON2_PARALLELISM`; defaults 64 MiB / 3 / 4, RFC 9106). Boot fails below the OWASP minimums
  (19456 KiB, 2 passes), checked by hand:
  `ARGON2_MEMORY_KIB=1024 npm run app:command -- migration:status` exits 1 with the reason.
  `test/e2e-env.ts` sets `ARGON2_ALLOW_BELOW_MINIMUM=true` and 1 MiB / 1 pass, so tests hash fast.
- `checkHash`: argon2id PHC (constant-time compare) or bcrypt (`$2a$` / `$2b$` / `$2y$`);
  anything else never matches.
- `needsRehash`: bcrypt, or argon2id weaker than the config. `AuthService.validateForPassword`
  rehashes after a successful check through the new `UserRepository.updatePassword`.
- `ConcurrencyLimit` (`PASSWORD_HASH_CONCURRENCY`, default 4) runs argon2 and bcrypt work; a
  finishing task hands its slot to the next waiter, so the limit never overshoots.
- `userFactory` goes through `createHash`, so tests use argon2id. No seeder creates passwords.
- bcrypt stays installed (only `checkHash` uses it). Removing it later: check
  `SELECT count(*) FROM users WHERE password LIKE '$2%'` is 0 in every deployment (or force a
  password reset for the rest), then uninstall `bcrypt` / `@types/bcrypt` and its `allowScripts`
  entry.
- Unit specs for `HashEncryptService` and `AuthService` now bootstrap the service with cheap
  parameters; the old bcrypt `createHash` assertions became argon2id ones (intended change).
- Checks: build, typecheck, lint pass; `npm test` 324 passed; `npm run test:e2e` 96 passed.

### Part 3: other hashes (2026-12-04, committed)

- Client secrets: SHA-512 with a constant-time compare since phase 02a; checked, nothing to change.
- Storage signing key (`src/environment/configs/storage.ts`, used when `STORAGE_SIGNING_KEYS` is
  not set): HKDF-SHA-512 over `APP_SECRET` (salt `nestjs-template:storage-signing`, info
  `storage-signing:v2`, 64 bytes) instead of SHA-256 over a prefixed secret.
- `@nestjs/storage` signs links with HMAC-SHA-256 and does not let the algorithm be chosen
  (`url-signer.util.js`, `mac`), so it stays. HMAC-SHA-256 is sound; the plan said to raise it
  only if it is an option.
- Deploy note: signed links issued before the deploy stop working (they are short-lived).
- Checks: signed-file and upload e2e suites pass (11 tests).

### Part 4: RSA 4096 / RS512, docs, legacy removal (2026-12-04, committed)

Done with the rule the user set on 2026-12-04: **treat the template as a new project**, with no
compatibility paths for existing deployments unless asked for (the `password` grant is the
explicit exception). So this part differs from the plan:

- **No RS256 / no-`kid` path.** Verification accepts RS512 only. A key named by the token's `kid`
  is used when it is the previous key; otherwise the current key. There is no "previous key with
  its own algorithm" rule because no RS256 tokens need to survive.
- **4096 bits are required everywhere, not only in production.** The app has no production flag,
  and a new project generates 4096-bit keys from the start. The boot error names the fix
  (`--force` for the current key, `oauth:keys:drop-previous` for the previous one).
- **`decryptLegacyCtr` and `APP_ENCRYPT_HEX_KEY` are removed** (part 1 had kept them).
- Only the previous **public** key is kept on rotation (verification needs nothing else), in
  `storage/previous-public-key.pem`.

What changed:

- `jwtOptionsForKeys` (`src/auth/services/jwt-token-manager/jwt-key-set.ts`): the only place that
  sets keys and algorithms. Signs RS512 with `kid` = RFC 7638 JWK thumbprint; verifies RS512 only
  through `secretOrKeyProvider` (previous key when the `kid` names it, current key otherwise).
  `JwtTokenManagerService` reads the three files and calls it; `basicE2eSetup` calls it with a
  throwaway 4096-bit pair.
- `oauth:generate-keys`: 4096-bit; `--rotate` copies the current public key to
  `previous-public-key.pem` first, refuses when one is already kept or when the current key is
  under 4096 bits, and refuses together with `--force`.
- `oauth:keys:drop-previous` (new, standalone like `oauth:generate-keys`, so it runs when a bad
  previous key stops the app from booting).
- README: key rotation steps, argon2 and rate-limit variables, CLI table. AGENTS.md: bearer token
  and key derivation rules, the e2e key pair.

Tests:

- Unit (`jwt-key-set.spec.ts`, real `JwtService` and keys): RS512 + thumbprint `kid`; a previous
  key's tokens verify after rotation and stop after it is dropped; new tokens use the new key;
  `alg: none`, HS256 signed with the public key, RS256 under the current key, and a token naming
  the previous `kid` but signed by another key are refused; keys under 4096 bits refused.
  `JwtTokenManagerService` spec: reads `previous-public-key.pem`, refuses a 2048-bit key at boot.
  Key generation spec: 4096 bits, rotation, one rotation at a time, drop, small-key refusal.
- e2e: issued access and refresh tokens are RS512 with a `kid`; the HS256 forgery regression still
  passes.
- Checked by hand against `storage/`: the app refused the old 2048-bit dev key with the fix in the
  message; `--rotate` refused to keep it; `--force` replaced it; the app booted; `--rotate` kept
  the previous public key; the app booted with it; `drop-previous` removed it (and says so when
  there is nothing to drop).
- Checks: build, typecheck, lint pass; `npm test` 339 passed; `npm run test:e2e` 96 passed.
