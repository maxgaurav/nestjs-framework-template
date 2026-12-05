# 08 — Native apps on PKCE (the password grant stays, deprecated)

**Status: not started.** Runs **after** the MikroORM migration (README, order).

Goal: native and desktop apps sign in through the system browser with code + PKCE, so they get every
sign-in method (Google blocks its sign-in inside embedded webviews).

**Decision (2026-12-05): the `password` grant is kept, still deprecated.** It is not removed: Part B
below is cancelled and stays only as a record. New apps keep using code + PKCE; the password grant
remains for apps migrating from older codebases.

## Part A — native apps

- [ ] **Docs (README):** how a native app signs in:
  - iOS `ASWebAuthenticationSession`, Android Custom Tabs, desktop: the system browser with a
    loopback redirect (`http://127.0.0.1:<port>/callback`);
  - public client (`--public`), no secret; redirect URI as a custom scheme
    (`com.example.app:/oauth/callback`) or a claimed HTTPS link;
  - recommended libraries: AppAuth (iOS/Android), expo-auth-session (React Native);
  - tokens in the response body (`token_delivery: body`), stored in the Keychain / Keystore.
- [ ] **Loopback redirect URIs:** for `http://127.0.0.1` / `http://[::1]` URIs, ignore the port
      when matching (RFC 8252 §7.3); every other URI stays an exact match.
- [ ] e2e: a public client with a custom-scheme redirect URI and a loopback URI with a different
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

_Not run yet._
