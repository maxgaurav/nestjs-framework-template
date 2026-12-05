import { createHash, timingSafeEqual } from 'node:crypto';

/** The only PKCE method accepted (`plain` is refused, RFC 9700 §2.1.1) */
export const PKCE_METHOD = 'S256';

/** An S256 challenge: base64url of a SHA-256 digest, without padding (RFC 7636 §4.2) */
export const S256_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/** RFC 7636 §4.1: 43 to 128 unreserved characters */
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

/**
 * Whether a PKCE code verifier matches an S256 challenge (RFC 7636 §4.6): the challenge is
 * base64url(SHA-256(verifier)). Compared in constant time.
 */
export const pkceVerifierMatches = (
  challenge: string,
  verifier: string,
): boolean => {
  if (!VERIFIER.test(verifier) || !S256_CHALLENGE.test(challenge)) {
    return false;
  }
  const expected = Buffer.from(
    createHash('sha256').update(verifier).digest('base64url'),
  );
  return timingSafeEqual(expected, Buffer.from(challenge));
};
