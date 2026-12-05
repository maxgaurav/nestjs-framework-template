import { redirectUriMatches } from './redirect-uri-match.js';

describe('redirectUriMatches', () => {
  const registered = [
    'https://app.example.com/callback',
    'com.example.app:/oauth/callback',
    'http://127.0.0.1/callback',
    'http://[::1]:8080/cb?x=1',
    'http://localhost:4200/callback',
  ];

  it.each([
    'https://app.example.com/callback',
    'com.example.app:/oauth/callback',
    'http://127.0.0.1/callback',
    'http://127.0.0.1:51004/callback',
    'http://[::1]/cb?x=1',
    'http://[::1]:9/cb?x=1',
    'http://localhost:4200/callback',
  ])('accepts %s', (uri) => {
    expect(redirectUriMatches(registered, uri)).toBe(true);
  });

  it.each([
    // Exact everywhere else: no normalisation, no prefixes
    'https://app.example.com/callback/',
    'https://app.example.com:8443/callback',
    'com.example.app:/oauth/callback/x',
    // Loopback: only the port may differ
    'http://127.0.0.1:51004/callback/',
    'http://127.0.0.1:51004/other',
    'http://[::1]:9/cb?x=2',
    'https://127.0.0.1:51004/callback',
    'http://127.0.0.2:51004/callback',
    // localhost gets no port exception
    'http://localhost:4300/callback',
    'http://127.0.0.1:51004@evil.example/callback',
  ])('refuses %s', (uri) => {
    expect(redirectUriMatches(registered, uri)).toBe(false);
  });
});
