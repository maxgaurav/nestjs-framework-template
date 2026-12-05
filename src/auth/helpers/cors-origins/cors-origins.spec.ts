import { corsOrigins } from './cors-origins.js';

describe('corsOrigins', () => {
  it('adds the cookie clients origins to the configured ones, once each', () => {
    expect(
      corsOrigins(
        ['https://www.example.com', 'https://app.example.com'],
        ['https://app.example.com', 'https://admin.example.com'],
      ),
    ).toEqual([
      'https://www.example.com',
      'https://app.example.com',
      'https://admin.example.com',
    ]);
  });

  it('keeps "*" while no cookie client exists', () => {
    expect(corsOrigins(['*'], [])).toEqual(['*']);
  });

  it('refuses to boot with "*" and a cookie client', () => {
    expect(() => corsOrigins(['*'], ['https://app.example.com'])).toThrow(
      /ALLOWED_ORIGINS is "\*" but cookie clients exist/,
    );
  });
});
