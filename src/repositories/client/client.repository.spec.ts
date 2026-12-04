import { hashClientSecret, secretMatches } from './client.repository.js';

// Client lookup, creation and revocation are covered end to end (test/auth, test/cli)
describe('client secrets', () => {
  it('stores a secret as its SHA-512 hex', () => {
    expect(hashClientSecret('secret')).toMatch(/^[0-9a-f]{128}$/);
    expect(hashClientSecret('secret')).toEqual(hashClientSecret('secret'));
    expect(hashClientSecret('secret')).not.toEqual(hashClientSecret('other'));
  });

  it('matches the presented secret against the stored hash', () => {
    const stored = hashClientSecret('secret');

    expect(secretMatches('secret', stored)).toBe(true);
    expect(secretMatches('wrong', stored)).toBe(false);
  });

  it('never matches a malformed stored hash', () => {
    expect(secretMatches('secret', 'abc')).toBe(false);
    expect(secretMatches('secret', '')).toBe(false);
  });
});
