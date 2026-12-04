import { redirectUriProblem } from './redirect-uri-problem.js';

describe('redirectUriProblem', () => {
  it.each([
    'https://app.example.com/callback',
    'https://app.example.com:8443/oauth/callback?source=web',
    'http://localhost:4200/callback',
    'http://127.0.0.1:53682/callback',
    'http://[::1]:8080/callback',
    'com.example.app:/oauth/callback',
    'com.example.app://callback',
  ])('accepts %s', (uri) => {
    expect(redirectUriProblem(uri)).toBeNull();
  });

  it.each([
    ['/callback', 'is not an absolute URI'],
    ['app.example.com/callback', 'is not an absolute URI'],
    ['https://app.example.com/callback#done', 'must not contain a fragment'],
    ['http://app.example.com/callback', 'must use https'],
    ['http://localhost.attacker.example/callback', 'must use https'],
    ['javascript:alert(1)', 'forbidden scheme javascript:'],
    ['data:text/html,hi', 'forbidden scheme data:'],
    ['file:///etc/passwd', 'forbidden scheme file:'],
  ])('refuses %s', (uri, problem) => {
    expect(redirectUriProblem(uri)).toContain(problem);
  });
});
