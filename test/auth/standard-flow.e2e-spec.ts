import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import {
  clientFactory,
  TEST_REDIRECT_URI,
  type TestClient,
} from '../factories/client.factory.js';
import { userFactory } from '../factories/user.factory.js';
import {
  GrantTypes,
  TokenGrantTypes,
} from '../../src/auth/grant-types/grant-type-implementation.js';
import { BearerProbeModule } from './bearer-probe.module.js';
import { authorizeInBrowser } from './authorize-in-browser.js';
import type { UserEntity } from '../../src/databases/entities/user.entity.js';

/**
 * The flow as a standard OAuth client library drives it (RFC 6749 §4.1, RFC 7636, RFC 6750):
 * standard parameter names, form-urlencoded token requests without an Accept header, HTTP Basic
 * client authentication, RFC 6749 §5.2 errors.
 */
describe('Standard OAuth flow (e2e)', () => {
  let app: NestExpressApplication;
  const password = 'Secret-password-1';
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  beforeAll(async () => {
    [app] = await basicE2eSetup({ rootModule: BearerProbeModule });
  });

  afterAll(async () => {
    await app.close();
  });

  const basic = (id: string, secret: string) =>
    `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64')}`;

  const authorize = (
    client: TestClient,
    user: UserEntity,
    query: Record<string, string> = {},
  ) => authorizeInBrowser(app, client, user, password, query);

  /** A form-urlencoded token request, as client libraries send it (no Accept header) */
  const tokenRequest = (
    body: Record<string, string>,
    authorization?: string,
  ) => {
    const call = request(app.getHttpServer())
      .post('/oauth/token')
      .type('form')
      .send(body);
    return authorization ? call.set('Authorization', authorization) : call;
  };

  const me = (accessToken?: string) => {
    const call = request(app.getHttpServer())
      .get('/bearer-probe/me')
      .set('Accept', 'application/json');
    return accessToken
      ? call.set('Authorization', `Bearer ${accessToken}`)
      : call;
  };

  it('signs a public client in with PKCE, calls the API and refreshes', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.PKCE, {
        isPublic: true,
      });
      const user = await userFactory(app, { password });

      const callback = await authorize(client, user, {
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });
      expect(callback.searchParams.get('state')).toEqual('af0ifjsldkj');

      const tokens = await tokenRequest({
        grant_type: TokenGrantTypes.AuthorizationCode,
        code: callback.searchParams.get('code')!,
        redirect_uri: TEST_REDIRECT_URI,
        client_id: client.id,
        code_verifier: verifier,
      }).expect(HttpStatus.OK);
      expect(tokens.headers['cache-control']).toEqual('no-store');
      expect(tokens.body).toEqual({
        access_token: expect.any(String),
        token_type: 'Bearer',
        expires_in: 30 * 24 * 60 * 60,
        refresh_token: expect.any(String),
        expires_at: expect.any(String),
        type: 'Bearer',
      });

      expect(
        (await me(tokens.body.access_token as string).expect(HttpStatus.OK))
          .body,
      ).toEqual({ id: user.id });

      // A public client refreshes with its client_id alone
      const refreshed = await tokenRequest({
        grant_type: TokenGrantTypes.RefreshToken,
        refresh_token: tokens.body.refresh_token as string,
        client_id: client.id,
      }).expect(HttpStatus.OK);
      await me(refreshed.body.access_token as string).expect(HttpStatus.OK);
    }));

  it('authenticates a confidential client with HTTP Basic (client_secret_basic)', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const callback = await authorize(client, user);

      const tokens = await tokenRequest(
        {
          grant_type: TokenGrantTypes.AuthorizationCode,
          code: callback.searchParams.get('code')!,
          redirect_uri: TEST_REDIRECT_URI,
        },
        basic(client.id, client.plainSecret!),
      ).expect(HttpStatus.OK);

      await tokenRequest(
        {
          grant_type: TokenGrantTypes.RefreshToken,
          refresh_token: tokens.body.refresh_token as string,
        },
        basic(client.id, client.plainSecret!),
      ).expect(HttpStatus.OK);
    }));

  it('accepts a JSON token request too', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const callback = await authorize(client, user);

      await request(app.getHttpServer())
        .post('/oauth/token')
        .send({
          grant_type: TokenGrantTypes.AuthorizationCode,
          code: callback.searchParams.get('code')!,
          redirect_uri: TEST_REDIRECT_URI,
          client_id: client.id,
          client_secret: client.plainSecret,
        })
        .expect(HttpStatus.OK);
    }));

  describe('RFC 6749 §5.2 errors', () => {
    it('answers a wrong HTTP Basic secret with 401 invalid_client and WWW-Authenticate', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);

        const response = await tokenRequest(
          {
            grant_type: TokenGrantTypes.RefreshToken,
            refresh_token: 'x',
          },
          basic(client.id, 'wrong'),
        ).expect(HttpStatus.UNAUTHORIZED);

        expect(response.body).toEqual({
          error: 'invalid_client',
          error_description: expect.any(String),
        });
        expect(response.headers['www-authenticate']).toEqual(
          'Basic realm="oauth"',
        );
      }));

    it('answers an unknown client in the body with 401 and no WWW-Authenticate', async () => {
      const response = await tokenRequest({
        grant_type: TokenGrantTypes.RefreshToken,
        refresh_token: 'x',
        client_id: 'not-a-client',
      }).expect(HttpStatus.UNAUTHORIZED);

      expect(response.body.error).toEqual('invalid_client');
      expect(response.headers['www-authenticate']).toBeUndefined();
    });

    it('refuses two client authentication methods at once', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);

        const response = await tokenRequest(
          {
            grant_type: TokenGrantTypes.RefreshToken,
            refresh_token: 'x',
            client_secret: client.plainSecret!,
          },
          basic(client.id, client.plainSecret!),
        ).expect(HttpStatus.BAD_REQUEST);

        expect(response.body.error).toEqual('invalid_request');
      }));

    it.each(['client_credentials', 'authorization-code', 'pkce'])(
      'answers grant_type=%s with unsupported_grant_type',
      async (grantType) => {
        const response = await tokenRequest({ grant_type: grantType }).expect(
          HttpStatus.BAD_REQUEST,
        );
        expect(response.body.error).toEqual('unsupported_grant_type');
      },
    );

    it('refuses a code from a client registered for the password grant', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);

        const response = await tokenRequest({
          grant_type: TokenGrantTypes.AuthorizationCode,
          code: '7d5f4c2a-1b3e-4f6a-9c8d-0e1f2a3b4c5d',
          redirect_uri: TEST_REDIRECT_URI,
          client_id: client.id,
          client_secret: client.plainSecret!,
        }).expect(HttpStatus.BAD_REQUEST);

        expect(response.body.error).toEqual('unauthorized_client');
      }));
  });

  describe('native apps (RFC 8252)', () => {
    it.each([
      [
        'a custom scheme',
        'com.example.app:/oauth/callback',
        'com.example.app:/oauth/callback',
      ],
      [
        'a loopback IP on the port the app listens on',
        'http://127.0.0.1/oauth/callback',
        'http://127.0.0.1:51004/oauth/callback',
      ],
    ])('signs a public client in through %s', (_case, registered, requested) =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE, {
          isPublic: true,
          redirectUris: [registered],
        });
        const user = await userFactory(app, { password });

        const callback = await authorize(client, user, {
          redirect_uri: requested,
          code_challenge: challenge,
          code_challenge_method: 'S256',
        });
        expect(callback.toString().startsWith(`${requested}?code=`)).toBe(true);

        const tokens = await tokenRequest({
          grant_type: TokenGrantTypes.AuthorizationCode,
          code: callback.searchParams.get('code')!,
          redirect_uri: requested,
          client_id: client.id,
          code_verifier: verifier,
        }).expect(HttpStatus.OK);
        await me(tokens.body.access_token as string).expect(HttpStatus.OK);
      }),
    );

    it('keeps every other redirect URI an exact match', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE, {
          isPublic: true,
          redirectUris: ['http://localhost:4200/callback'],
        });
        const page = await request(app.getHttpServer())
          .get('/oauth/authorization')
          .query({
            response_type: 'code',
            client_id: client.id,
            redirect_uri: 'http://localhost:4300/callback',
            code_challenge: challenge,
            code_challenge_method: 'S256',
          })
          .set('Accept', 'text/html')
          .expect(HttpStatus.BAD_REQUEST);
        expect(page.text).toContain(
          'The redirect URI is not registered for this client',
        );
      }));
  });

  describe('RFC 6750 bearer errors', () => {
    it('answers a request without a token with a bare Bearer challenge', async () => {
      const response = await me().expect(HttpStatus.UNAUTHORIZED);
      expect(response.headers['www-authenticate']).toEqual('Bearer');
    });

    it('answers an invalid token with error="invalid_token"', async () => {
      const response = await me('not-a-token').expect(HttpStatus.UNAUTHORIZED);
      expect(response.headers['www-authenticate']).toEqual(
        'Bearer error="invalid_token"',
      );
    });
  });
});
