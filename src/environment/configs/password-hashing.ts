import { PasswordHashingConfig } from '../environment-types.interface.js';

/** OWASP minimums for argon2id; boot fails below them */
export const ARGON2_MINIMUM = { memoryKiB: 19456, passes: 2, parallelism: 1 };

const integer = (key: string, fallback: number): number => {
  const value = process.env[key];
  if (value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${key} must be a positive integer (got "${value}")`);
  }
  return parsed;
};

/**
 * Defaults: RFC 9106 second recommended option (64 MiB, 3 passes, 4 lanes).
 * `ARGON2_ALLOW_BELOW_MINIMUM=true` lifts the minimums; only `test/e2e-env.ts` sets it, so tests
 * hash quickly.
 */
export const passwordHashingConfig = () => {
  const config = {
    memoryKiB: integer('ARGON2_MEMORY_KIB', 65536),
    passes: integer('ARGON2_PASSES', 3),
    parallelism: integer('ARGON2_PARALLELISM', 4),
    maxConcurrent: integer('PASSWORD_HASH_CONCURRENCY', 4),
  } satisfies PasswordHashingConfig;

  if (process.env['ARGON2_ALLOW_BELOW_MINIMUM'] !== 'true') {
    for (const name of ['memoryKiB', 'passes', 'parallelism'] as const) {
      if (config[name] < ARGON2_MINIMUM[name]) {
        throw new Error(
          `argon2 ${name} ${config[name]} is below the minimum ${ARGON2_MINIMUM[name]} (ARGON2_* variables)`,
        );
      }
    }
  }
  return { passwordHashing: config };
};
