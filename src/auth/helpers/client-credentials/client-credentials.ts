import { OAuthError } from '../../errors/oauth-error/oauth.error.js';

export interface ClientCredentials {
  clientId: string | null;
  /** `null` for a public client */
  clientSecret: string | null;
  /** Sent with HTTP Basic (`client_secret_basic`) */
  basic: boolean;
}

/** RFC 6749 §2.3.1: Basic credentials are form-urlencoded before base64 */
const formDecode = (value: string): string =>
  decodeURIComponent(value.replace(/\+/g, ' '));

const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

/**
 * The client credentials of a token request: HTTP Basic (`client_secret_basic`) or
 * `client_id` / `client_secret` in the body (`client_secret_post`, or a public client's id
 * alone). Using both methods at once is refused (RFC 6749 §2.3), as is a body `client_id` that
 * differs from the Basic one.
 */
export const clientCredentials = (
  authorization: string | undefined,
  body: { client_id?: unknown; client_secret?: unknown },
): ClientCredentials => {
  const bodyId = text(body.client_id);
  const bodySecret = text(body.client_secret);
  if (!authorization) {
    return { clientId: bodyId, clientSecret: bodySecret, basic: false };
  }

  const [scheme, encoded] = authorization.split(' ');
  if (scheme?.toLowerCase() !== 'basic' || !encoded) {
    throw new OAuthError(
      'invalid_client',
      'Client authentication must use HTTP Basic',
      true,
    );
  }
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  let clientId: string;
  let clientSecret: string;
  try {
    clientId = formDecode(decoded.slice(0, separator));
    clientSecret = formDecode(decoded.slice(separator + 1));
  } catch {
    clientId = '';
    clientSecret = '';
  }
  if (separator < 1 || clientId === '' || clientSecret === '') {
    throw new OAuthError(
      'invalid_client',
      'Malformed HTTP Basic client credentials',
      true,
    );
  }
  if (bodySecret !== null) {
    throw new OAuthError(
      'invalid_request',
      'Use one client authentication method: HTTP Basic or client_secret in the body',
    );
  }
  if (bodyId !== null && bodyId !== clientId) {
    throw new OAuthError(
      'invalid_request',
      'client_id differs from the HTTP Basic client',
    );
  }
  return { clientId, clientSecret, basic: true };
};
