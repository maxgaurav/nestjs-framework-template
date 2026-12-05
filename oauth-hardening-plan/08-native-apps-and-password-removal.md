# 08 — Native apps on PKCE (the password grant stays, deprecated)

**Status: part A done; part B cancelled** (see Outcome). Runs **after** the MikroORM migration (README, order).

Goal: native and desktop apps sign in through the system browser with code + PKCE, so they get every
sign-in method (Google blocks its sign-in inside embedded webviews).

**Decision (2026-12-05): the `password` grant is kept, still deprecated.** It is not removed: Part B
below is cancelled and stays only as a record. New apps keep using code + PKCE; the password grant
remains for apps migrating from older codebases.

## Part A — native apps

- [x] **Docs (README):** how a native app signs in:
  - iOS `ASWebAuthenticationSession`, Android Custom Tabs, desktop: the system browser with a
    loopback redirect (`http://127.0.0.1:<port>/callback`);
  - public client (`--public`), no secret; redirect URI as a custom scheme
    (`com.example.app:/oauth/callback`) or a claimed HTTPS link;
  - recommended libraries: AppAuth (iOS/Android), expo-auth-session (React Native);
  - tokens in the response body (`token_delivery: body`), stored in the Keychain / Keystore.
- [x] **Loopback redirect URIs:** for `http://127.0.0.1` / `http://[::1]` URIs, ignore the port
      when matching (RFC 8252 §7.3); every other URI stays an exact match.
- [x] e2e: a public client with a custom-scheme redirect URI and a loopback URI with a different
      port both complete the flow.

## Part B — remove the password grant (cancelled: the grant stays, deprecated)

Only when **every** app migrating from an older codebase has moved to code + PKCE. Check first:

- [ ] No active client has `grant_type = 'password'` in any production database (query per
      deployment); token logs show no `password` grant requests for at least 30 days.
- [ ] Remove `GrantTypes.ImplicitPassword`, `ImplicitPasswordGrantType` and its spec, the
      `GrantTypeMappings` entry, and the `email` / `password` fields of `AccessTokenDto`.
- [ ] Migration: revoke any remaining `password` clients (`is_revoked = true`); keep the rows.
- [ ] Remove the deprecation notes from AGENTS.md and README; the CLI no longer offers `password`.
- [ ] e2e: `grant_type=password` → `unsupported_grant_type`.

## Check

- `npm run build`, `npm run typecheck`, `npm run lint` pass.
- `npm test` and `npm run test:e2e` pass.

## Prompt (part A)

```text
Read oauth-hardening-plan/README.md and oauth-hardening-plan/08-native-apps-and-password-removal.md,
and follow AGENTS.md. Phases 04 and 07 are done. Implement part A only: the native-app section of
the README and port-insensitive matching for loopback redirect URIs (RFC 8252 §7.3), with the listed
e2e tests. Run build, typecheck, lint, unit and e2e tests. Tick the checkboxes, write the Outcome
section, and stop without committing.
```

## Outcome

Part A done. Part B stays cancelled: the password grant is kept, deprecated, and its boxes stay
unticked on purpose. Phase 07 was not a prerequisite in practice, since part A needs only the
standard flow (phase 04); SSO is parked (phase 07 Outcome).

- **Loopback redirect URIs:** `redirectUriMatches` (`src/auth/helpers/redirect-uri-match/`, unit
  tested) is used by `RedirectUriRegisteredValidator`.
  - Matching stays an exact string match, except for `http://127.0.0.1` and `http://[::1]`, where
    only the port is ignored (RFC 8252 §7.3). The comparison is on the raw strings with the port
    cut out, not on parsed URLs, so URL normalisation cannot loosen the match: path and query
    still match exactly.
  - `localhost` gets no exception (RFC 8252 §8.3 recommends the IP literal).
  - Registration already accepted custom schemes and loopback hosts (phase 01).
  - The token request must repeat the exact URI the code was issued for, port included: the code
    stores the requested URI.
- **README:** "Native and desktop apps": the system browser (`ASWebAuthenticationSession`, Custom
  Tabs, loopback for desktop), public `pkce` clients with body delivery, redirect URI kinds with
  CLI examples, AppAuth and expo-auth-session. AGENTS.md notes the loopback exception.
- **Tests:** `standard-flow.e2e-spec.ts` now covers a public client with a custom-scheme redirect
  and one with a loopback URI requested on another port, both through to an API call, and a
  `localhost` URI on another port refused. There is also a unit spec of the matcher (accepted
  and refused cases, including a userinfo trick).
- **Checks:** build, typecheck, lint, unit (411), e2e (172).
