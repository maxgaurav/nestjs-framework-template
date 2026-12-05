import {
  expiresAfter,
  isExchangeable,
  parseTokenTtl,
  withinReuseGrace,
} from './token-lifetime.js';

describe('token lifetimes', () => {
  const now = new Date('2026-12-05T10:00:00.000Z');

  it('expires a lifetime in seconds after now, and never without one', () => {
    expect(expiresAfter(60, now)).toEqual(new Date('2026-12-05T10:01:00.000Z'));
    expect(expiresAfter(null, now)).toBeNull();
  });

  it.each([
    ['3600', 3600],
    [' 60 ', 60],
    ['none', null],
    ['NONE', null],
  ])('parses %j', (value, expected) => {
    expect(parseTokenTtl(value)).toEqual(expected);
  });

  it.each(['0', '-5', '1.5', '1e3', 'abc', '', '99999999999999999999'])(
    'refuses %j',
    (value) => {
      expect(() => parseTokenTtl(value)).toThrow(/positive number of seconds/);
    },
  );

  it('keeps the reuse grace window for 30 seconds', () => {
    const rotated = (msAgo: number) => new Date(now.getTime() - msAgo);
    expect(withinReuseGrace(rotated(0), now)).toBe(true);
    expect(withinReuseGrace(rotated(30_000), now)).toBe(true);
    expect(withinReuseGrace(rotated(30_001), now)).toBe(false);
  });

  it('exchanges only a refresh token that is unrotated, unexpired and not revoked', () => {
    const token = (state: {
      expires_at?: Date | null;
      rotated_at?: Date | null;
      revoked_at?: Date | null;
    }) => ({
      expires_at: state.expires_at ?? null,
      rotated_at: state.rotated_at ?? null,
      accessToken: { $: { revoked_at: state.revoked_at ?? null } },
    });
    const later = new Date(now.getTime() + 1000);
    const earlier = new Date(now.getTime() - 1000);

    expect(isExchangeable(token({}), now)).toBe(true);
    expect(isExchangeable(token({ expires_at: later }), now)).toBe(true);
    expect(isExchangeable(token({ expires_at: earlier }), now)).toBe(false);
    expect(isExchangeable(token({ rotated_at: earlier }), now)).toBe(false);
    expect(isExchangeable(token({ revoked_at: earlier }), now)).toBe(false);
  });
});
