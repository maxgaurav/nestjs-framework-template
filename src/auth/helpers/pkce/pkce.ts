import { createHash } from 'node:crypto';

/**
 * Whether a PKCE code verifier matches the challenge sent with the authorization request
 * (RFC 7636 §4.6): the challenge is the base64url hash of the raw verifier.
 */
export const pkceVerifierMatches = (
  challenge: string,
  verifier: string,
  algorithm: string,
): boolean => {
  const challengeBuf = Buffer.from(
    challenge.replace(/-/g, '+').replace(/_/g, '/') +
      '=='.slice((challenge.length + 2) % 4),
    'base64',
  );
  // Hash the raw UTF-8 verifier; it is not decoded
  const hash = createHash(algorithm).update(verifier).digest();

  return Buffer.compare(challengeBuf, hash) === 0;
};
