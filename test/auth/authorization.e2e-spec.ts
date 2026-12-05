import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { clientFactory } from '../factories/client.factory.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';

describe('GET /oauth/authorization (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    [app] = await basicE2eSetup();
  });

  afterAll(async () => {
    await app.close();
  });

  const authorize = (query: Record<string, string>) =>
    request(app.getHttpServer())
      .get('/oauth/authorization')
      .query(query)
      .set('Accept', 'text/html');

  const redirectUri = 'http://localhost:4200/callback';
  const validQuery = (clientId: string): Record<string, string> => ({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
  });
  // RFC 7636 appendix B
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

  it('shows the login page for a valid request', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);

      const response = await authorize(validQuery(client.id)).expect(
        HttpStatus.OK,
      );
      expect(response.text).toContain('<form');
    }));

  // Regression: the failed GET redirected to its own URL (recorded as "previous" before the
  // pipe ran), which a browser follows forever
  it('renders the problems instead of redirecting when parameters are missing', async () => {
    const response = await authorize({}).expect(HttpStatus.BAD_REQUEST);

    expect(response.headers['location']).toBeUndefined();
    expect(response.text).toContain(
      'data-testid="invalid-authorization-request"',
    );
    expect(response.text).toContain('client_id');
    expect(response.text).toContain('redirect_uri');
  });

  // Regression: the client lookup ran on a non-UUID and Postgres failed the request (500)
  it('reports a malformed client id instead of failing', async () => {
    const response = await authorize(validQuery('not-a-uuid')).expect(
      HttpStatus.BAD_REQUEST,
    );

    expect(response.text).toContain('client_id must be a UUID');
  });

  it('does not redirect for an unknown client, even with an external referrer', async () => {
    const response = await authorize(validQuery(randomUUID()))
      .set('Referer', 'https://client.example/start')
      .expect(HttpStatus.BAD_REQUEST);

    expect(response.headers['location']).toBeUndefined();
    expect(response.text).toContain('The client id is not valid');
  });

  it('answers JSON clients with the standard 422 validation format', async () => {
    const response = await request(app.getHttpServer())
      .get('/oauth/authorization')
      .set('Accept', 'application/json')
      .expect(HttpStatus.UNPROCESSABLE_ENTITY);

    expect(response.body).toEqual(
      expect.objectContaining({
        errors: expect.objectContaining({ client_id: expect.any(Array) }),
      }),
    );
  });

  describe('refusals once the client and redirect URI are valid (RFC 6749 §4.1.2.1)', () => {
    /** The error parameters of the redirect back to the client */
    const redirectedError = (response: request.Response) => {
      expect(response.status).toEqual(HttpStatus.FOUND);
      const location = new URL(response.headers['location'] as string);
      expect(`${location.origin}${location.pathname}`).toEqual(redirectUri);
      expect(location.searchParams.get('code')).toBeNull();
      return {
        error: location.searchParams.get('error'),
        state: location.searchParams.get('state'),
      };
    };

    it.each([
      ['no response_type', { response_type: '' }, 'invalid_request'],
      [
        'response_type=token',
        { response_type: 'token' },
        'unsupported_response_type',
      ],
      [
        'the plain PKCE method',
        { code_challenge: challenge, code_challenge_method: 'plain' },
        'invalid_request',
      ],
      [
        'a challenge without a method (plain by default)',
        { code_challenge: challenge },
        'invalid_request',
      ],
    ])('sends %s back as %s, with the state', (_case, query, error) =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);
        const response = await authorize({
          ...validQuery(client.id),
          state: 'xyz',
          ...query,
        });

        expect(redirectedError(response)).toEqual({ error, state: 'xyz' });
      }),
    );

    it('requires PKCE from a public client', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE, {
          isPublic: true,
        });

        expect(redirectedError(await authorize(validQuery(client.id)))).toEqual(
          { error: 'invalid_request', state: null },
        );
        await authorize({
          ...validQuery(client.id),
          code_challenge: challenge,
          code_challenge_method: 'S256',
        }).expect(HttpStatus.OK);
      }));

    it('refuses a client registered for the password grant', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);

        expect(
          redirectedError(await authorize(validQuery(client.id))).error,
        ).toEqual('unauthorized_client');
      }));
  });
});
