/** A client's access and refresh token lifetime unless set otherwise: 30 days, in seconds */
export const DEFAULT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * How long a rotated refresh token still answers with its successor pair: covers parallel
 * requests and a lost response. Reuse after it revokes the whole family.
 */
export const REFRESH_REUSE_GRACE_MS = 30_000;

/**
 * When a token with this lifetime expires; `null` lifetime → never
 */
export const expiresAfter = (
  ttlSeconds: number | null,
  now: Date = new Date(),
): Date | null =>
  ttlSeconds === null ? null : new Date(now.getTime() + ttlSeconds * 1000);

/**
 * Parses a CLI lifetime: a positive number of seconds, or `none` for tokens that never expire
 */
export const parseTokenTtl = (value: string): number | null => {
  if (value.trim().toLowerCase() === 'none') {
    return null;
  }
  const seconds = Number(value);
  if (
    !/^\d+$/.test(value.trim()) ||
    !Number.isSafeInteger(seconds) ||
    seconds < 1
  ) {
    throw new Error(
      `A token lifetime is a positive number of seconds or "none", got "${value}"`,
    );
  }
  return seconds;
};

/**
 * Whether a refresh token rotated at `rotatedAt` is still inside the reuse grace window
 */
export const withinReuseGrace = (
  rotatedAt: Date,
  now: Date = new Date(),
): boolean => now.getTime() - rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS;

/** What decides whether a refresh token can still be exchanged */
interface RefreshTokenState {
  expires_at: Date | null;
  rotated_at: Date | null;
  accessToken: { $: { revoked_at: Date | null } };
}

/**
 * A refresh token that can be exchanged for a new pair: not rotated, not expired, and its access
 * token not revoked (a revoked family revokes the access tokens)
 */
export const isExchangeable = (
  refreshToken: RefreshTokenState,
  now: Date = new Date(),
): boolean =>
  refreshToken.rotated_at === null &&
  refreshToken.accessToken.$.revoked_at === null &&
  (refreshToken.expires_at === null ||
    refreshToken.expires_at.getTime() >= now.getTime());
