import { RateLimit, RateLimitConfig } from '../environment-types.interface.js';

/** `<limit>/<seconds>` from the variable, e.g. `30/60`, or the default */
const rateLimit = (key: string, fallback: RateLimit): RateLimit => {
  const match = /^(\d+)\/(\d+)$/.exec(process.env[key]?.trim() ?? '');
  return match?.[1] && match[2]
    ? { limit: parseInt(match[1], 10), ttlSeconds: parseInt(match[2], 10) }
    : fallback;
};

export const rateLimitConfig = () => ({
  rateLimit: {
    tokenPerIp: rateLimit('RATE_LIMIT_TOKEN_PER_IP', {
      limit: 60,
      ttlSeconds: 60,
    }),
    tokenPerClient: rateLimit('RATE_LIMIT_TOKEN_PER_CLIENT', {
      limit: 300,
      ttlSeconds: 60,
    }),
    loginPerIp: rateLimit('RATE_LIMIT_LOGIN_PER_IP', {
      limit: 20,
      ttlSeconds: 60,
    }),
    loginPerEmail: rateLimit('RATE_LIMIT_LOGIN_PER_EMAIL', {
      limit: 10,
      ttlSeconds: 600,
    }),
  } satisfies RateLimitConfig,
});
