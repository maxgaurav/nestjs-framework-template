import { isRegistrableOrigin, parseCookies } from './token-delivery.js';

describe('token delivery helpers', () => {
  it.each([
    'https://app.example.com',
    'https://app.example.com:8443',
    'http://localhost:5173',
  ])('accepts the origin %s', (origin) => {
    expect(isRegistrableOrigin(origin)).toBe(true);
  });

  it.each([
    'http://app.example.com',
    'https://app.example.com/',
    'https://app.example.com/path',
    'https://app.example.com:443',
    'https://user@app.example.com',
    'https://APP.example.com',
    'app.example.com',
    '*',
    'null',
  ])('refuses the origin %s', (origin) => {
    expect(isRegistrableOrigin(origin)).toBe(false);
  });

  it('reads cookies, keeping the first of duplicates', () => {
    expect(
      parseCookies('a=1; __Host-at-app=x.y.z;b=2; a=3; broken; =v'),
    ).toEqual(
      new Map([
        ['a', '1'],
        ['__Host-at-app', 'x.y.z'],
        ['b', '2'],
      ]),
    );
    expect(parseCookies(undefined)).toEqual(new Map());
  });
});
