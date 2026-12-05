import { fromPackageUserId, toPackageUserId } from './package-user-id.js';

describe('package user ids', () => {
  it('round-trips a numeric id', () => {
    expect(fromPackageUserId(toPackageUserId(42))).toBe(42);
  });

  it.each(['', '0', '-1', '1.5', '01', 'abc', '1e3', '99999999999999999999'])(
    'refuses %j',
    (value) => {
      expect(() => fromPackageUserId(value)).toThrow('Not a user id');
    },
  );
});
