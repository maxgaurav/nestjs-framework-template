import { createHash } from 'node:crypto';
import { pkceVerifierMatches } from './pkce.js';

describe('pkceVerifierMatches', () => {
  // RFC 7636 appendix B
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

  it('matches the RFC 7636 S256 example', () => {
    expect(pkceVerifierMatches(challenge, verifier, 'sha256')).toBe(true);
  });

  it('refuses another verifier or algorithm', () => {
    expect(pkceVerifierMatches(challenge, `${verifier}x`, 'sha256')).toBe(
      false,
    );
    expect(pkceVerifierMatches(challenge, verifier, 'sha512')).toBe(false);
  });

  it('accepts a SHA-512 challenge in base64url', () => {
    const sha512 = createHash('sha512').update(verifier).digest('base64url');
    expect(pkceVerifierMatches(sha512, verifier, 'sha512')).toBe(true);
  });
});
