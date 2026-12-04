import { GrantTypes } from '../../grant-types/grant-type-implementation.js';
import {
  clientRegistrationProblems,
  usesRedirectUris,
} from './client-registration-problems.js';

describe('clientRegistrationProblems', () => {
  it('accepts a public PKCE client with redirect URIs and scopes', () => {
    expect(
      clientRegistrationProblems({
        grantType: GrantTypes.PKCE,
        isPublic: true,
        redirectUris: [
          'https://app.example.com/callback',
          'com.example.app:/callback',
        ],
        scopes: ['orders:read', 'profile'],
      }),
    ).toEqual([]);
  });

  it('accepts a registration with nothing optional', () => {
    expect(
      clientRegistrationProblems({ grantType: GrantTypes.AuthorizationCode }),
    ).toEqual([]);
  });

  it.each([
    GrantTypes.AuthorizationCode,
    GrantTypes.ImplicitPassword,
    GrantTypes.RefreshToken,
  ])('refuses a public %s client', (grantType) => {
    expect(clientRegistrationProblems({ grantType, isPublic: true })).toEqual([
      `Only pkce clients can be public (got ${grantType})`,
    ]);
  });

  it('reports every bad redirect URI and scope', () => {
    expect(
      clientRegistrationProblems({
        grantType: GrantTypes.PKCE,
        redirectUris: [
          'http://app.example.com/cb',
          'https://ok.example.com/cb',
        ],
        scopes: ['has space', 'ok', 'quote"d'],
      }),
    ).toEqual([
      expect.stringContaining('must use https'),
      '"has space" is not a valid scope',
      '"quote"d" is not a valid scope',
    ]);
  });

  it('knows which grants redirect', () => {
    expect(usesRedirectUris(GrantTypes.PKCE)).toBe(true);
    expect(usesRedirectUris(GrantTypes.AuthorizationCode)).toBe(true);
    expect(usesRedirectUris(GrantTypes.ImplicitPassword)).toBe(false);
  });
});
