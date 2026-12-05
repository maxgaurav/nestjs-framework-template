import { OAuthError } from '../../errors/oauth-error/oauth.error.js';

/**
 * The one answer for a refresh token that cannot be exchanged: unknown, expired, rotated,
 * revoked or issued to another client (RFC 6749 §5.2 `invalid_grant`)
 */
export const invalidRefreshToken = () =>
  new OAuthError('invalid_grant', 'The refresh token is invalid or expired');
