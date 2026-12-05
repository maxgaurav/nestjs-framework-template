import { pkceVerifierMatches } from './pkce.js';

describe('pkceVerifierMatches', () => {
  // RFC 7636 appendix B
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

  it('matches the RFC 7636 S256 example', () => {
    expect(pkceVerifierMatches(challenge, verifier)).toBe(true);
  });

  it('refuses another verifier', () => {
    expect(pkceVerifierMatches(challenge, `${verifier}x`)).toBe(false);
  });

  it('refuses the plain method: the verifier sent as its own challenge', () => {
    expect(pkceVerifierMatches(verifier, verifier)).toBe(false);
  });

  it.each(['short', 'x'.repeat(129), `${'a'.repeat(42)} `])(
    'refuses a verifier outside RFC 7636 §4.1 (%j)',
    (bad) => {
      expect(pkceVerifierMatches(challenge, bad)).toBe(false);
    },
  );
});
