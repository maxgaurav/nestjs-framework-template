import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import type { ConfigService } from '@nestjs/config';
import type {
  RateLimit,
  RateLimitConfig,
} from '../../environment/environment-types.interface.js';
import { clientCredentials } from '../helpers/client-credentials/client-credentials.js';

/**
 * Named throttlers for the sign-in endpoints. A route guarded by ThrottlerGuard runs every
 * throttler, so each route skips the pairs that are not its own (`TOKEN_ONLY` / `LOGIN_ONLY`).
 */
export enum SignInThrottlers {
  TokenPerIp = 'token-per-ip',
  TokenPerClient = 'token-per-client',
  LoginPerIp = 'login-per-ip',
  LoginPerEmail = 'login-per-email',
}

/** `@SkipThrottle(TOKEN_ONLY)` on the token endpoint */
export const TOKEN_ONLY = {
  [SignInThrottlers.LoginPerIp]: true,
  [SignInThrottlers.LoginPerEmail]: true,
};

/** `@SkipThrottle(LOGIN_ONLY)` on the authorization page's sign-in steps */
export const LOGIN_ONLY = {
  [SignInThrottlers.TokenPerIp]: true,
  [SignInThrottlers.TokenPerClient]: true,
};

interface ThrottledRequest {
  ip?: string;
  body?: Record<string, unknown> | null;
  headers?: { authorization?: string };
}

const ipTracker = (req: ThrottledRequest) => `ip:${req.ip ?? 'unknown'}`;

/** A string field of the body, or the IP when it is missing (never one shared bucket) */
const bodyTracker =
  (field: string, normalise: (value: string) => string = (value) => value) =>
  (req: ThrottledRequest) => {
    const value = req.body?.[field];
    return typeof value === 'string' && value.trim() !== ''
      ? `${field}:${normalise(value.trim())}`
      : ipTracker(req);
  };

/** The token request's client, from HTTP Basic or the body, or the IP without one */
const clientTracker = (req: ThrottledRequest) => {
  try {
    const { clientId } = clientCredentials(
      req.headers?.authorization,
      req.body ?? {},
    );
    if (clientId !== null && clientId.trim() !== '') {
      return `client_id:${clientId.trim()}`;
    }
  } catch {
    // Malformed credentials: refused by the endpoint, counted per IP here
  }
  return ipTracker(req);
};

const throttler = (
  name: SignInThrottlers,
  { limit, ttlSeconds }: RateLimit,
  getTracker: (req: ThrottledRequest) => string,
) => ({ name, limit, ttl: ttlSeconds * 1000, getTracker });

/**
 * In-memory storage: limits are per process, so in cluster mode each worker counts on its own
 * (the effective limit is the configured one times the worker count).
 */
export const signInThrottlerOptions = (
  config: ConfigService,
): ThrottlerModuleOptions => {
  const limits = config.getOrThrow<RateLimitConfig>('rateLimit');
  return {
    throttlers: [
      throttler(SignInThrottlers.TokenPerIp, limits.tokenPerIp, ipTracker),
      throttler(
        SignInThrottlers.TokenPerClient,
        limits.tokenPerClient,
        clientTracker,
      ),
      throttler(SignInThrottlers.LoginPerIp, limits.loginPerIp, ipTracker),
      throttler(
        SignInThrottlers.LoginPerEmail,
        limits.loginPerEmail,
        bodyTracker('email', (email) => email.toLowerCase()),
      ),
    ],
  };
};
