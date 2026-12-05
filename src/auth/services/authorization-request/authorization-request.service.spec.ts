import { authorizationRequestProblem } from './authorization-request.service.js';
import { GrantTypes } from '../../grant-types/grant-type-implementation.js';
import type { AuthorizationDto } from '../../dtos/authorization.dto.js';

describe('authorizationRequestProblem', () => {
  // RFC 7636 appendix B
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  type Client = { grant_type: GrantTypes; secret: string | null };
  const confidential: Client = {
    grant_type: GrantTypes.AuthorizationCode,
    secret: 'hash',
  };
  const publicClient: Client = { grant_type: GrantTypes.PKCE, secret: null };
  const request = (fields: Partial<AuthorizationDto> = {}) =>
    ({
      client_id: 'id',
      redirect_uri: 'https://app.example.com/cb',
      response_type: 'code',
      ...fields,
    }) as AuthorizationDto;
  const code = (fields: Partial<AuthorizationDto>, client = confidential) =>
    authorizationRequestProblem(request(fields), client)?.[0] ?? null;

  it('accepts a confidential client with or without PKCE', () => {
    expect(code({})).toBeNull();
    expect(
      code({ code_challenge: challenge, code_challenge_method: 'S256' }),
    ).toBeNull();
  });

  it('accepts a public client with an S256 challenge', () => {
    expect(
      code(
        { code_challenge: challenge, code_challenge_method: 'S256' },
        publicClient,
      ),
    ).toBeNull();
  });

  it('requires PKCE from a public client', () => {
    expect(code({}, publicClient)).toEqual('invalid_request');
  });

  it.each([
    [{ response_type: undefined }, 'invalid_request'],
    [{ response_type: '' }, 'invalid_request'],
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ code_challenge: challenge }, 'invalid_request'],
    [
      { code_challenge: challenge, code_challenge_method: 'plain' },
      'invalid_request',
    ],
    [{ code_challenge_method: 'S256' }, 'invalid_request'],
    [
      { code_challenge: 'too-short', code_challenge_method: 'S256' },
      'invalid_request',
    ],
    [
      { code_challenge: [challenge], code_challenge_method: 'S256' },
      'invalid_request',
    ],
  ])('refuses %j with %s', (fields, error) => {
    expect(code(fields as Partial<AuthorizationDto>)).toEqual(error);
  });

  it('refuses a client registered for the password grant', () => {
    expect(
      code({}, { grant_type: GrantTypes.ImplicitPassword, secret: 'hash' }),
    ).toEqual('unauthorized_client');
  });
});
