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
import { TokenDelivery } from '../../src/auth/helpers/token-delivery/token-delivery.js';
import type { UserEntity } from '../../src/databases/entities/user.entity.js';
import { BearerProbeModule } from './bearer-probe.module.js';
import { authorizeInBrowser } from './authorize-in-browser.js';

/** The `Set-Cookie` lines of a response, by cookie name */
const setCookies = (response: request.Response): Map<string, string> => {
  const header = response.headers['set-cookie'] as unknown as
    | string[]
    | undefined;
  return new Map(
    (header ?? []).map((line) => [line.slice(0, line.indexOf('=')), line]),
  );
};

/** `name=value` of a `Set-Cookie` line */
const pairOf = (line: string | undefined) => (line ?? '').split(';')[0] ?? '';

/**
 * Cookie mode (phase 05): SPAs on our subdomains keep their tokens in HttpOnly cookies, one
 * session per SPA. Requests carry the cookies by hand: Secure cookies are never sent over the
 * test's plain HTTP by a cookie jar.
 */
describe('Cookie mode for SPAs (e2e)', () => {
  let app: NestExpressApplication;
  const password = 'Secret-password-1';
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const run = randomBytes(3).toString('hex');

  beforeAll(async () => {
    [app] = await basicE2eSetup({ rootModule: BearerProbeModule });
  });

  afterAll(async () => {
    await app.close();
  });

  const cookieClient = (name: string) =>
    clientFactory(app, GrantTypes.PKCE, {
      isPublic: true,
      tokenDelivery: TokenDelivery.Cookie,
      cookieSlug: `${name}-${run}`,
      allowedOrigins: [originOf(name)],
    });
  const originOf = (name: string) => `https://${name}-${run}.example.com`;
  const accessCookie = (name: string) => `__Host-at-${name}-${run}`;
  const refreshCookie = (name: string) => `__Secure-rt-${name}-${run}`;

  /** Signs the user in on the SPA `name`; returns the token response */
  const signIn = async (
    client: TestClient,
    name: string,
    user: UserEntity,
    cookie = '',
  ) => {
    const callback = await authorizeInBrowser(app, client, user, password, {
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    return request(app.getHttpServer())
      .post('/oauth/token')
      .set('Origin', originOf(name))
      .set('Cookie', cookie)
      .type('form')
      .send({
        grant_type: TokenGrantTypes.AuthorizationCode,
        code: callback.searchParams.get('code')!,
        redirect_uri: TEST_REDIRECT_URI,
        client_id: client.id,
        code_verifier: verifier,
      });
  };

  /** An API call from the SPA `origin` with these cookies */
  const me = (origin: string, cookie: string) =>
    request(app.getHttpServer())
      .get('/bearer-probe/me')
      .set('Accept', 'application/json')
      .set('Origin', origin)
      .set('Cookie', cookie);

  const logout = (name: string, cookie: string, everywhere = false) =>
    request(app.getHttpServer())
      .post(`/oauth/logout${everywhere ? '?everywhere=1' : ''}`)
      .set('Accept', 'application/json')
      .set('Content-Type', 'application/json')
      .set('Origin', originOf(name))
      .set('Cookie', cookie)
      .send('{}');

  it('keeps the tokens out of the body, in HttpOnly cookies', () =>
    managedTransaction(app, async () => {
      const client = await cookieClient('app');
      const user = await userFactory(app, { password });

      const response = await signIn(client, 'app', user);
      expect(response.status).toEqual(HttpStatus.OK);

      expect(response.body).toEqual({
        token_type: 'Bearer',
        expires_in: 30 * 24 * 60 * 60,
      });
      const cookies = setCookies(response);
      const access = cookies.get(accessCookie('app'));
      const refresh = cookies.get(refreshCookie('app'));
      for (const line of [access, refresh]) {
        expect(line).toMatch(/; HttpOnly/);
        expect(line).toMatch(/; Secure/);
        expect(line).toMatch(/; SameSite=Strict/);
        expect(line).toMatch(/; Max-Age=2592000;/);
        expect(line).not.toMatch(/Domain=/i);
      }
      expect(access).toMatch(/; Path=\/;/);
      expect(refresh).toMatch(/; Path=\/oauth\/token;/);

      const user2 = await me(originOf('app'), pairOf(access)).expect(
        HttpStatus.OK,
      );
      expect(user2.body).toEqual({ id: user.id });
    }));

  it('keeps one session per SPA, each read only from its own origin', () =>
    managedTransaction(app, async () => {
      const appClient = await cookieClient('app');
      const adminClient = await cookieClient('admin');
      const user = await userFactory(app, { password });
      const admin = await userFactory(app, { password });

      const appCookie = pairOf(
        setCookies(await signIn(appClient, 'app', user)).get(
          accessCookie('app'),
        ),
      );
      const adminCookie = pairOf(
        setCookies(await signIn(adminClient, 'admin', admin)).get(
          accessCookie('admin'),
        ),
      );
      const both = `${appCookie}; ${adminCookie}`;

      // The browser sends both cookies to the API; the Origin picks the session
      expect(
        (await me(originOf('app'), both).expect(HttpStatus.OK)).body,
      ).toEqual({ id: user.id });
      expect(
        (await me(originOf('admin'), both).expect(HttpStatus.OK)).body,
      ).toEqual({ id: admin.id });

      // The admin cookie from the app's origin is not read
      await me(originOf('app'), adminCookie).expect(HttpStatus.UNAUTHORIZED);
      // ...nor the admin token under the app's cookie name
      await me(
        originOf('app'),
        `${accessCookie('app')}=${adminCookie.split('=')[1]}`,
      ).expect(HttpStatus.UNAUTHORIZED);
      // No Origin (and no Referer fallback): no cookie session
      await request(app.getHttpServer())
        .get('/bearer-probe/me')
        .set('Accept', 'application/json')
        .set('Referer', `${originOf('app')}/page`)
        .set('Cookie', both)
        .expect(HttpStatus.UNAUTHORIZED);
    }));

  it('refuses token requests from an origin the client did not register', () =>
    managedTransaction(app, async () => {
      const client = await cookieClient('app');
      await cookieClient('admin');
      const user = await userFactory(app, { password });

      expect((await signIn(client, 'admin', user)).status).toEqual(
        HttpStatus.FORBIDDEN,
      );
    }));

  it('requires JSON for cookie-authenticated changes', () =>
    managedTransaction(app, async () => {
      const client = await cookieClient('app');
      const user = await userFactory(app, { password });
      const cookie = pairOf(
        setCookies(await signIn(client, 'app', user)).get(accessCookie('app')),
      );
      const change = (contentType: string, origin = originOf('app')) =>
        request(app.getHttpServer())
          .post('/bearer-probe/me')
          .set('Accept', 'application/json')
          .set('Origin', origin)
          .set('Cookie', cookie)
          .set('Content-Type', contentType)
          .send(contentType === 'application/json' ? '{}' : 'x');

      await change('text/plain').expect(HttpStatus.FORBIDDEN);
      await change('application/x-www-form-urlencoded').expect(
        HttpStatus.FORBIDDEN,
      );
      await change('application/json').expect(HttpStatus.OK);
      // A foreign origin finds no cookie client, so no session
      await change('application/json', 'https://evil.example').expect(
        HttpStatus.UNAUTHORIZED,
      );
    }));

  it('refreshes from the refresh cookie and resets both cookies', () =>
    managedTransaction(app, async () => {
      const client = await cookieClient('app');
      const user = await userFactory(app, { password });
      const first = setCookies(await signIn(client, 'app', user));

      const refreshed = await request(app.getHttpServer())
        .post('/oauth/token')
        .set('Origin', originOf('app'))
        .set('Cookie', pairOf(first.get(refreshCookie('app'))))
        .type('form')
        .send({
          grant_type: TokenGrantTypes.RefreshToken,
          client_id: client.id,
        })
        .expect(HttpStatus.OK);

      const second = setCookies(refreshed);
      expect(pairOf(second.get(accessCookie('app')))).not.toEqual(
        pairOf(first.get(accessCookie('app'))),
      );
      expect(pairOf(second.get(refreshCookie('app')))).not.toEqual(
        pairOf(first.get(refreshCookie('app'))),
      );
      await me(originOf('app'), pairOf(first.get(accessCookie('app')))).expect(
        HttpStatus.UNAUTHORIZED,
      );
      await me(originOf('app'), pairOf(second.get(accessCookie('app')))).expect(
        HttpStatus.OK,
      );
    }));

  it('ends the earlier session of the same SPA on a new sign-in', () =>
    managedTransaction(app, async () => {
      const client = await cookieClient('app');
      const user = await userFactory(app, { password });
      const old = pairOf(
        setCookies(await signIn(client, 'app', user)).get(accessCookie('app')),
      );

      const fresh = pairOf(
        setCookies(await signIn(client, 'app', user, old)).get(
          accessCookie('app'),
        ),
      );

      await me(originOf('app'), old).expect(HttpStatus.UNAUTHORIZED);
      await me(originOf('app'), fresh).expect(HttpStatus.OK);
    }));

  it('logs out of one SPA, or of every app', () =>
    managedTransaction(app, async () => {
      const appClient = await cookieClient('app');
      const adminClient = await cookieClient('admin');
      const user = await userFactory(app, { password });
      const appCookie = () =>
        signIn(appClient, 'app', user).then((response) =>
          pairOf(setCookies(response).get(accessCookie('app'))),
        );
      const adminCookie = pairOf(
        setCookies(await signIn(adminClient, 'admin', user)).get(
          accessCookie('admin'),
        ),
      );

      const firstApp = await appCookie();
      const loggedOut = await logout('app', firstApp).expect(
        HttpStatus.NO_CONTENT,
      );
      expect(setCookies(loggedOut).get(accessCookie('app'))).toMatch(
        /Max-Age=0/,
      );
      expect(setCookies(loggedOut).get(refreshCookie('app'))).toMatch(
        /Max-Age=0/,
      );
      await me(originOf('app'), firstApp).expect(HttpStatus.UNAUTHORIZED);
      await me(originOf('admin'), adminCookie).expect(HttpStatus.OK);

      const secondApp = await appCookie();
      await logout('admin', adminCookie, true).expect(HttpStatus.NO_CONTENT);
      await me(originOf('app'), secondApp).expect(HttpStatus.UNAUTHORIZED);
      await me(originOf('admin'), adminCookie).expect(HttpStatus.UNAUTHORIZED);
    }));

  it('logs a body client out with its bearer token', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.PKCE, {
        isPublic: true,
      });
      const user = await userFactory(app, { password });
      const callback = await authorizeInBrowser(app, client, user, password, {
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });
      const tokens = await request(app.getHttpServer())
        .post('/oauth/token')
        .type('form')
        .send({
          grant_type: TokenGrantTypes.AuthorizationCode,
          code: callback.searchParams.get('code')!,
          redirect_uri: TEST_REDIRECT_URI,
          client_id: client.id,
          code_verifier: verifier,
        })
        .expect(HttpStatus.OK);
      const bearer = `Bearer ${tokens.body.access_token as string}`;

      const response = await request(app.getHttpServer())
        .post('/oauth/logout')
        .set('Accept', 'application/json')
        .set('Authorization', bearer)
        .expect(HttpStatus.NO_CONTENT);

      expect(response.headers['set-cookie']).toBeUndefined();
      await request(app.getHttpServer())
        .get('/bearer-probe/me')
        .set('Accept', 'application/json')
        .set('Authorization', bearer)
        .expect(HttpStatus.UNAUTHORIZED);
    }));
});
