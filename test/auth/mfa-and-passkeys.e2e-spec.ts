import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { MfaService, PasskeyService } from '@nestjs/authentication';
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
import { passwordSignIn } from './authorize-in-browser.js';
import { secretOf, totp } from '../helpers/totp.js';
import { VirtualAuthenticator } from '../helpers/virtual-authenticator.js';
import type { UserEntity } from '../../src/databases/entities/user.entity.js';
import { UserMfaFailureEntity } from '../../src/databases/entities/account/user-mfa-failure.entity.js';
import type { SystemConfig } from '../../src/environment/environment-types.interface.js';
import { ConfigService } from '@nestjs/config';

/**
 * Two-factor authentication on the authorization page (authenticator codes, recovery codes,
 * clients that require it), passkey sign-in, the account API, and the deprecated password grant
 * refusing users with MFA.
 */
describe('MFA and passkeys (e2e)', () => {
  let app: NestExpressApplication;
  let origin: string;
  const password = 'Secret-password-1';
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const pkce = { code_challenge: challenge, code_challenge_method: 'S256' };

  beforeAll(async () => {
    [app] = await basicE2eSetup();
    origin = new URL(
      app.get(ConfigService).getOrThrow<SystemConfig>('system').url,
    ).origin;
  });

  afterAll(async () => {
    await app.close();
  });

  const mfa = () => app.get(MfaService);

  /** Turns MFA on for the user, as the account API does; the secret, for codes */
  const enrollMfa = async (user: UserEntity): Promise<string> => {
    const { uri } = await mfa().enroll(String(user.id), user.email);
    const secret = secretOf(uri);
    expect(await mfa().confirm(String(user.id), totp(secret))).toBe(true);
    return secret;
  };

  const publicClient = (registration = {}) =>
    clientFactory(app, GrantTypes.PKCE, { isPublic: true, ...registration });

  const pathOf = (location: string) => {
    const url = new URL(location, origin);
    return url.pathname + url.search;
  };

  const exchange = (client: TestClient, location: string) => {
    const code = new URL(location).searchParams.get('code');
    expect(code).toEqual(expect.any(String));
    return request(app.getHttpServer())
      .post('/oauth/token')
      .type('form')
      .send({
        grant_type: TokenGrantTypes.AuthorizationCode,
        code: code!,
        redirect_uri: TEST_REDIRECT_URI,
        client_id: client.id,
        code_verifier: verifier,
      })
      .expect(HttpStatus.OK);
  };

  /** A bearer token for the account API, from the full flow (before MFA is turned on) */
  const accessTokenFor = async (user: UserEntity): Promise<string> => {
    const client = await publicClient();
    const { location } = await passwordSignIn(
      app,
      client,
      user,
      password,
      pkce,
    );
    const tokens = await exchange(client, location);
    return tokens.body.access_token as string;
  };

  const api = (token: string) => {
    const server = app.getHttpServer();
    const authorized = (call: request.Test) =>
      call
        .set('Accept', 'application/json')
        .set('Authorization', `Bearer ${token}`);
    return {
      get: (path: string) => authorized(request(server).get(`/api/v1${path}`)),
      post: (path: string) =>
        authorized(request(server).post(`/api/v1${path}`)),
      delete: (path: string) =>
        authorized(request(server).delete(`/api/v1${path}`)),
    };
  };

  describe('authorization page', () => {
    it('asks for a code after the password, refuses a wrong one, then issues the code', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const secret = await enrollMfa(user);
        const client = await publicClient();

        const { browser, location } = await passwordSignIn(
          app,
          client,
          user,
          password,
          pkce,
        );
        expect(pathOf(location)).toEqual('/oauth/authorization/mfa');

        const page = await browser
          .get('/oauth/authorization/mfa')
          .set('Accept', 'text/html')
          .expect(HttpStatus.OK);
        expect(page.text).toContain(
          'Enter the code from your authenticator app',
        );

        await browser
          .post('/oauth/authorization/mfa')
          .type('form')
          .set('Accept', 'text/html')
          .set('Referer', `${origin}/oauth/authorization/mfa`)
          .send({ code: '000000' })
          .expect(HttpStatus.FOUND);
        const refused = await browser
          .get('/oauth/authorization/mfa')
          .set('Accept', 'text/html')
          .expect(HttpStatus.OK);
        expect(refused.text).toContain('The code is not valid');

        // The confirming code's step is spent: the next one
        const done = await browser
          .post('/oauth/authorization/mfa')
          .type('form')
          .set('Accept', 'text/html')
          .send({ code: totp(secret, 1) })
          .expect(HttpStatus.FOUND);
        const callback = new URL(done.headers['location'] as string);
        expect(callback.origin + callback.pathname).toEqual(TEST_REDIRECT_URI);
        expect(callback.searchParams.get('state')).toEqual('af0ifjsldkj');
        await exchange(client, done.headers['location'] as string);

        // The step is over: the MFA page is gone with it
        await browser
          .get('/oauth/authorization/mfa')
          .set('Accept', 'text/html')
          .expect(HttpStatus.UNAUTHORIZED);
      }));

    it('accepts a recovery code once', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        await enrollMfa(user);
        const [recoveryCode] = await mfa().generateRecoveryCodes(
          String(user.id),
        );
        const client = await publicClient();

        const first = await passwordSignIn(app, client, user, password, pkce);
        const used = await first.browser
          .post('/oauth/authorization/mfa')
          .type('form')
          .set('Accept', 'text/html')
          .send({ code: recoveryCode })
          .expect(HttpStatus.FOUND);
        expect(
          new URL(used.headers['location'] as string).searchParams.has('code'),
        ).toBe(true);

        const second = await passwordSignIn(app, client, user, password, pkce);
        const again = await second.browser
          .post('/oauth/authorization/mfa')
          .type('form')
          .set('Accept', 'text/html')
          .set('Referer', `${origin}/oauth/authorization/mfa`)
          .send({ code: recoveryCode })
          .expect(HttpStatus.FOUND);
        expect(pathOf(again.headers['location'] as string)).toEqual(
          '/oauth/authorization/mfa',
        );
      }));

    it('locks the account out after repeated wrong codes, and keeps counting them', () =>
      managedTransaction(app, async (em) => {
        const user = await userFactory(app, { password });
        const secret = await enrollMfa(user);
        const client = await publicClient();
        const { browser } = await passwordSignIn(
          app,
          client,
          user,
          password,
          pkce,
        );
        const attempt = (code: string) =>
          browser
            .post('/oauth/authorization/mfa')
            .type('form')
            .set('Accept', 'text/html')
            .set('Referer', `${origin}/oauth/authorization/mfa`)
            .send({ code })
            .expect(HttpStatus.FOUND);

        for (let i = 0; i < 5; i++) {
          await attempt('000000');
        }
        // A refused request does not roll its failure back
        em.clear();
        expect(await em.count(UserMfaFailureEntity, { user: user.id })).toBe(5);

        const locked = await attempt(totp(secret, 1));
        expect(pathOf(locked.headers['location'] as string)).toEqual(
          '/oauth/authorization/mfa',
        );
      }));

    it('makes a user of a require_mfa client set up an authenticator before the code', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const client = await publicClient({ requireMfa: true });

        const { browser, location } = await passwordSignIn(
          app,
          client,
          user,
          password,
          pkce,
        );
        expect(pathOf(location)).toEqual('/oauth/authorization/mfa');

        // No way around the setup
        await browser
          .post('/oauth/authorization/mfa/continue')
          .set('Accept', 'text/html')
          .set('Referer', `${origin}/oauth/authorization/mfa`)
          .expect(HttpStatus.FOUND)
          .expect('Location', `${origin}/oauth/authorization/mfa`);

        const setup = await browser
          .get('/oauth/authorization/mfa')
          .set('Accept', 'text/html')
          .expect(HttpStatus.OK);
        const secret = /<code data-secret>([A-Z2-7]+)<\/code>/.exec(
          setup.text,
        )?.[1];
        expect(secret).toEqual(expect.any(String));
        // A reload keeps the secret already scanned
        const reloaded = await browser
          .get('/oauth/authorization/mfa')
          .set('Accept', 'text/html')
          .expect(HttpStatus.OK);
        expect(reloaded.text).toContain(`<code data-secret>${secret}</code>`);

        const codes = await browser
          .post('/oauth/authorization/mfa/setup')
          .type('form')
          .set('Accept', 'text/html')
          .send({ code: totp(secret!) })
          .expect(HttpStatus.OK);
        expect(codes.text.match(/<li>[^<]+<\/li>/g)).toHaveLength(10);
        expect(await mfa().isEnrolled(String(user.id))).toBe(true);

        const done = await browser
          .post('/oauth/authorization/mfa/continue')
          .set('Accept', 'text/html')
          .expect(HttpStatus.FOUND);
        await exchange(client, done.headers['location'] as string);
      }));

    it('shows the MFA step only after a first factor', async () => {
      await request(app.getHttpServer())
        .get('/oauth/authorization/mfa')
        .set('Accept', 'text/html')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('signs in with a passkey, which skips the MFA step', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        await enrollMfa(user);
        const authenticator = new VirtualAuthenticator(origin);
        const passkeys = app.get(PasskeyService);
        await passkeys.verifyRegistration(
          String(user.id),
          authenticator.create(
            await passkeys.registrationOptions({
              id: String(user.id),
              name: user.email,
            }),
          ),
        );
        const client = await publicClient();

        // The login page keeps the authorization request in the session
        const page = await request(app.getHttpServer())
          .get('/oauth/authorization')
          .query({
            response_type: 'code',
            client_id: client.id,
            redirect_uri: TEST_REDIRECT_URI,
            state: 'xyz',
            ...pkce,
          })
          .set('Accept', 'text/html')
          .expect(HttpStatus.OK);
        expect(page.text).toContain('data-passkey-sign-in');
        const session = cookiePairs(page.headers['set-cookie']);

        const options = await request(app.getHttpServer())
          .get('/oauth/authorization/passkey/options')
          .set('Accept', 'application/json')
          .set('Cookie', session)
          .expect(HttpStatus.OK);
        const transaction = cookiePairs(options.headers['set-cookie']);
        expect(transaction).toMatch(/__Host-passkey_tx=/);

        // Without the cookie the challenge was bound to, the same assertion is refused
        const assertion = JSON.stringify(authenticator.get(options.body));
        await request(app.getHttpServer())
          .post('/oauth/authorization/passkey')
          .type('form')
          .set('Accept', 'text/html')
          .set('Cookie', session)
          .set('Referer', `${origin}/oauth/authorization`)
          .send({ credential: assertion })
          .expect(HttpStatus.FOUND)
          .expect('Location', `${origin}/oauth/authorization`);

        const options2 = await request(app.getHttpServer())
          .get('/oauth/authorization/passkey/options')
          .set('Accept', 'application/json')
          .set('Cookie', session)
          .expect(HttpStatus.OK);
        const done = await request(app.getHttpServer())
          .post('/oauth/authorization/passkey')
          .type('form')
          .set('Accept', 'text/html')
          .set(
            'Cookie',
            `${session}; ${cookiePairs(options2.headers['set-cookie'])}`,
          )
          .send({
            credential: JSON.stringify(authenticator.get(options2.body)),
          })
          .expect(HttpStatus.FOUND);
        const callback = new URL(done.headers['location'] as string);
        expect(callback.searchParams.get('state')).toEqual('xyz');
        await exchange(client, done.headers['location'] as string);
      }));
  });

  describe('deprecated password grant', () => {
    it('refuses users with MFA and clients that require it', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const tokenRequest = (client: TestClient) =>
          request(app.getHttpServer())
            .post('/oauth/token')
            .set('Accept', 'application/json')
            .send({
              grant_type: TokenGrantTypes.Password,
              client_id: client.id,
              client_secret: client.plainSecret,
              email: user.email,
              password,
            });

        const strict = await clientFactory(app, GrantTypes.ImplicitPassword, {
          requireMfa: true,
        });
        expect(
          (await tokenRequest(strict).expect(HttpStatus.BAD_REQUEST)).body,
        ).toMatchObject({
          error: 'invalid_grant',
        });

        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        await tokenRequest(client).expect(HttpStatus.OK);
        await enrollMfa(user);
        expect(
          (await tokenRequest(client).expect(HttpStatus.BAD_REQUEST)).body,
        ).toMatchObject({
          error: 'invalid_grant',
        });
      }));
  });

  describe('account API', () => {
    it('turns MFA on with a confirmed authenticator and shows the recovery codes once', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const me = api(await accessTokenFor(user));

        expect((await me.get('/me/mfa').expect(HttpStatus.OK)).body).toEqual({
          enabled: false,
          recovery_codes_remaining: 0,
        });
        const enrollment = await me.post('/me/mfa').expect(HttpStatus.CREATED);
        expect(enrollment.body).toEqual({
          secret: expect.stringMatching(/^[A-Z2-7]+$/),
          uri: expect.stringMatching(/^otpauth:\/\/totp\//),
        });
        const secret = enrollment.body.secret as string;

        await me
          .post('/me/mfa/confirm')
          .send({ code: '000000' })
          .expect(HttpStatus.UNPROCESSABLE_ENTITY);
        const confirmed = await me
          .post('/me/mfa/confirm')
          .send({ code: totp(secret) })
          .expect(HttpStatus.OK);
        expect(confirmed.body.recovery_codes).toHaveLength(10);

        expect((await me.get('/me/mfa').expect(HttpStatus.OK)).body).toEqual({
          enabled: true,
          recovery_codes_remaining: 10,
        });
        await me.post('/me/mfa').expect(HttpStatus.CONFLICT);
      }));

    it('needs a current code to regenerate recovery codes or turn MFA off', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const me = api(await accessTokenFor(user));
        const secret = await enrollMfa(user);

        await me.delete('/me/mfa').expect(HttpStatus.UNPROCESSABLE_ENTITY);
        await me
          .delete('/me/mfa')
          .send({ code: '000000' })
          .expect(HttpStatus.UNPROCESSABLE_ENTITY);
        await me
          .post('/me/mfa/recovery-codes')
          .send({ code: '000000' })
          .expect(HttpStatus.UNPROCESSABLE_ENTITY);

        const regenerated = await me
          .post('/me/mfa/recovery-codes')
          .send({ code: totp(secret, 1) })
          .expect(HttpStatus.CREATED);
        const [recoveryCode] = regenerated.body.recovery_codes as string[];

        await me
          .delete('/me/mfa')
          .send({ code: recoveryCode })
          .expect(HttpStatus.NO_CONTENT);
        expect(
          (await me.get('/me/mfa').expect(HttpStatus.OK)).body.enabled,
        ).toBe(false);
      }));

    it('registers, lists and removes passkeys; with MFA on adding one needs a code', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const other = await userFactory(app, { password });
        const me = api(await accessTokenFor(user));
        const them = api(await accessTokenFor(other));
        const authenticator = new VirtualAuthenticator(origin);

        const options = await me
          .post('/me/passkeys/options')
          .expect(HttpStatus.OK);
        expect(options.body).toMatchObject({
          rp: { id: new URL(origin).hostname },
          challenge: expect.any(String),
          excludeCredentials: [],
        });
        const stored = await me
          .post('/me/passkeys')
          .send({ credential: authenticator.create(options.body) })
          .expect(HttpStatus.CREATED);
        expect(stored.body).toEqual({
          id: expect.any(String),
          transports: ['internal'],
          last_used_at: null,
          created_at: expect.any(String),
          updated_at: expect.any(String),
        });
        const passkeyId = stored.body.id as string;

        // A replayed registration is refused
        await me
          .post('/me/passkeys')
          .send({ credential: authenticator.create(options.body) })
          .expect(HttpStatus.UNPROCESSABLE_ENTITY);

        const secret = await enrollMfa(user);
        const second = await me
          .post('/me/passkeys/options')
          .expect(HttpStatus.OK);
        const credential = new VirtualAuthenticator(origin).create(second.body);
        await me
          .post('/me/passkeys')
          .send({ credential })
          .expect(HttpStatus.UNPROCESSABLE_ENTITY);
        await me
          .post('/me/passkeys')
          .send({ credential, code: totp(secret, 1) })
          .expect(HttpStatus.CREATED);

        expect(
          (
            (await me.get('/me/passkeys').expect(HttpStatus.OK)).body as {
              id: string;
            }[]
          ).map(({ id }) => id),
        ).toEqual([passkeyId, credential.id]);

        await them
          .delete(`/me/passkeys/${passkeyId}`)
          .expect(HttpStatus.NOT_FOUND);
        await me
          .delete(`/me/passkeys/${passkeyId}`)
          .expect(HttpStatus.NO_CONTENT);
        await me
          .delete(`/me/passkeys/${passkeyId}`)
          .expect(HttpStatus.NOT_FOUND);
      }));
  });
});

/** `name=value` pairs of Set-Cookie headers, for a Cookie header */
const cookiePairs = (setCookie: string | string[] | undefined): string =>
  ([] as string[])
    .concat(setCookie ?? [])
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
