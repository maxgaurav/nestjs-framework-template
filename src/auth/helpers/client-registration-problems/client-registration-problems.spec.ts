import { GrantTypes } from '../../grant-types/grant-type-implementation.js';
import {
  clientRegistrationProblems,
  tokenDeliveryProblems,
  type TokenDeliveryState,
  usesRedirectUris,
} from './client-registration-problems.js';
import { TokenDelivery } from '../token-delivery/token-delivery.js';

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

  it.each([GrantTypes.AuthorizationCode, GrantTypes.ImplicitPassword])(
    'refuses a public %s client',
    (grantType) => {
      expect(clientRegistrationProblems({ grantType, isPublic: true })).toEqual(
        [`Only pkce clients can be public (got ${grantType})`],
      );
    },
  );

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

describe('tokenDeliveryProblems', () => {
  const cookieClient: TokenDeliveryState = {
    grantType: GrantTypes.PKCE,
    isPublic: true,
    tokenDelivery: TokenDelivery.Cookie,
    cookieSlug: 'app',
    allowedOrigins: ['https://app.example.com'],
  };
  const bodyClient: TokenDeliveryState = {
    grantType: GrantTypes.AuthorizationCode,
    isPublic: false,
    tokenDelivery: TokenDelivery.Body,
    cookieSlug: null,
    allowedOrigins: [],
  };

  it('accepts a public pkce cookie client with a slug and an origin', () => {
    expect(tokenDeliveryProblems(cookieClient)).toEqual([]);
  });

  it('accepts a body client without cookie settings', () => {
    expect(tokenDeliveryProblems(bodyClient)).toEqual([]);
  });

  it.each([
    [{ isPublic: false }, 'public pkce clients only'],
    [{ grantType: GrantTypes.AuthorizationCode }, 'public pkce clients only'],
    [{ cookieSlug: null }, 'cookie slug'],
    [{ cookieSlug: 'App' }, 'cookie slug'],
    [{ cookieSlug: 'a'.repeat(21) }, 'cookie slug'],
    [{ allowedOrigins: [] }, 'at least one allowed origin'],
  ])('refuses a cookie client with %j', (change, problem) => {
    expect(tokenDeliveryProblems({ ...cookieClient, ...change })).toEqual([
      expect.stringContaining(problem),
    ]);
  });

  it('refuses cookie settings on a body client', () => {
    expect(
      tokenDeliveryProblems({
        ...bodyClient,
        cookieSlug: 'app',
        allowedOrigins: ['https://app.example.com'],
      }),
    ).toEqual([
      'Only cookie clients have a cookie slug',
      'Only cookie clients have allowed origins',
    ]);
  });
});
