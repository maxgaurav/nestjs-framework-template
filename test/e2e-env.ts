// Loaded before every e2e suite (vitest `setupFiles`). Config loaders read process.env and
// dotenv never overrides variables that are already set, so these win over the local .env.

// Tests must never deliver real mail: the in-memory transport records it for assertions
process.env['MAIL_DRIVER'] = 'memory';
// @nestjs/mail validates the sender at boot; keep tests independent of the local .env sender
process.env['MAIL_FROM_ADDRESS'] = 'noreply@example.com';
// Same store as CI; no session files written under storage/session
process.env['SESSION_DRIVER'] = 'memory';
// Every request comes from one IP and suites reuse few clients: keep the sign-in rate limits out
// of the way (the rate-limit suite sets its own)
for (const key of [
  'RATE_LIMIT_TOKEN_PER_IP',
  'RATE_LIMIT_TOKEN_PER_CLIENT',
  'RATE_LIMIT_LOGIN_PER_IP',
  'RATE_LIMIT_LOGIN_PER_EMAIL',
]) {
  process.env[key] ??= '100000/60';
}
// Cheap argon2 parameters so suites hash quickly; the explicit flag lifts the boot-time minimums,
// which apply everywhere else
process.env['ARGON2_ALLOW_BELOW_MINIMUM'] = 'true';
process.env['ARGON2_MEMORY_KIB'] ??= '1024';
process.env['ARGON2_PASSES'] ??= '1';
process.env['ARGON2_PARALLELISM'] ??= '1';
// A fixed key, so suites do not depend on the local .env having run the generator
process.env['MFA_ENCRYPTION_KEY'] ??=
  'e2e-only-mfa-key-not-used-anywhere-else-01234567';
