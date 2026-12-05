import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { MfaService } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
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
import { MagicLinkEntity } from '../../src/databases/entities/account/magic-link.entity.js';
import type { UserEntity } from '../../src/databases/entities/user.entity.js';
import type { SystemConfig } from '../../src/environment/environment-types.interface.js';

type Browser = ReturnType<typeof request.agent>;

/**
 * "Email me a sign-in link" and silent login on the authorization page: both end like every
 * other sign-in (the MFA step when needed, then the code).
 */
describe('Magic link and silent login (e2e)', () => {
  let app: NestExpressApplication;
  let origin: string;
  let mails: InMemoryMailTransport;
  const password = 'Secret-password-1';
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const pkce = { code_challenge: challenge, code_challenge_method: 'S256' };

  beforeAll(async () => {
    [app] = await basicE2eSetup();
    origin = new URL(
      app.get(ConfigService).getOrThrow<SystemConfig>('system').url,
    ).origin;
    mails = app.get(MailTransport);
  });

  beforeEach(() => mails.clear());

  afterAll(async () => {
    await app.close();
  });

  const publicClient = (registration = {}) =>
    clientFactory(app, GrantTypes.PKCE, { isPublic: true, ...registration });

  const pathOf = (location: string) => {
    const url = new URL(location, origin);
    return url.pathname + url.search;
  };

  /** The authorization page in a browser; the page's response */
  const openAuthorization = (
    browser: Browser,
    client: TestClient,
    query: Record<string, string> = {},
  ) =>
    browser
      .get('/oauth/authorization')
      .query({
        response_type: 'code',
        client_id: client.id,
        redirect_uri: TEST_REDIRECT_URI,
        state: 'af0ifjsldkj',
        ...pkce,
        ...query,
      })
      .set('Accept', 'text/html');

  const askForLink = async (browser: Browser, email: string) => {
    const asked = await browser
      .post('/oauth/authorization/magic-link')
      .type('form')
      .set('Accept', 'text/html')
      .send({ email })
      .expect(HttpStatus.FOUND);
    expect(pathOf(asked.headers['location'] as string)).toEqual(
      '/oauth/authorization/magic-link',
    );
    const page = await browser
      .get('/oauth/authorization/magic-link')
      .set('Accept', 'text/html')
      .expect(HttpStatus.OK);
    return page.text;
  };

  /** The path of the link mailed to the user (mailed after the request answered) */
  const mailedLink = async (user: UserEntity) => {
    const mail = await vi.waitFor(() =>
      mails.assertSent({ to: user.email, subject: 'Your sign-in link' }),
    );
    const link = /href="([^"]*\/oauth\/authorization\/magic-link\/[^"]+)"/.exec(
      mail.html ?? '',
    )?.[1];
    expect(link).toEqual(expect.any(String));
    return pathOf(link!);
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

  const expectCode = (location: string) => {
    const callback = new URL(location);
    expect(callback.origin + callback.pathname).toEqual(TEST_REDIRECT_URI);
    expect(callback.searchParams.get('state')).toEqual('af0ifjsldkj');
  };

  describe('magic link', () => {
    it('signs in once, in the browser that asked', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const client = await publicClient();
        const browser = request.agent(app.getHttpServer());
        await openAuthorization(browser, client).expect(HttpStatus.OK);

        expect(await askForLink(browser, user.email)).toContain(user.email);
        const link = await mailedLink(user);

        // Another browser (or a mail scanner) is refused, and does not use the link up
        const other = request.agent(app.getHttpServer());
        await openAuthorization(other, client).expect(HttpStatus.OK);
        const refused = await other
          .get(link)
          .set('Accept', 'text/html')
          .expect(HttpStatus.UNAUTHORIZED);
        expect(refused.text).toContain(
          'open it in the browser where you asked',
        );

        const opened = await browser
          .get(link)
          .set('Accept', 'text/html')
          .expect(HttpStatus.FOUND);
        expectCode(opened.headers['location'] as string);
        await exchange(client, opened.headers['location'] as string);

        // Used: a new sign-in in the same browser cannot use it again
        await openAuthorization(browser, client).expect(HttpStatus.OK);
        await browser
          .get(link)
          .set('Accept', 'text/html')
          .expect(HttpStatus.UNAUTHORIZED);
      }));

    it('expires', () =>
      managedTransaction(app, async (em) => {
        const user = await userFactory(app, { password });
        const client = await publicClient();
        const browser = request.agent(app.getHttpServer());
        await openAuthorization(browser, client).expect(HttpStatus.OK);
        await askForLink(browser, user.email);
        const link = await mailedLink(user);

        await em.nativeUpdate(
          MagicLinkEntity,
          { user: user.id },
          { expires_at: new Date(Date.now() - 1000) },
        );
        const expired = await browser
          .get(link)
          .set('Accept', 'text/html')
          .expect(HttpStatus.UNAUTHORIZED);
        expect(expired.text).toContain('expired or was used already');
      }));

    it('answers the same for an email without an account, and mails nothing', () =>
      managedTransaction(app, async () => {
        const client = await publicClient();
        const browser = request.agent(app.getHttpServer());
        await openAuthorization(browser, client).expect(HttpStatus.OK);

        const email = 'nobody-here@example.com';
        const page = await askForLink(browser, email);
        expect(page).toContain(email);
        expect(page).toContain('If');
        await new Promise((resolve) => setTimeout(resolve, 50));
        mails.assertNotSent({ to: email });
      }));

    it('is refused without the authorization page first', async () => {
      await request(app.getHttpServer())
        .post('/oauth/authorization/magic-link')
        .type('form')
        .set('Accept', 'text/html')
        .send({ email: 'someone@example.com' })
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('asks a user with MFA for a code', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const mfa = app.get(MfaService);
        const { uri } = await mfa.enroll(String(user.id), user.email);
        expect(await mfa.confirm(String(user.id), totp(secretOf(uri)))).toBe(
          true,
        );
        const client = await publicClient();
        const browser = request.agent(app.getHttpServer());
        await openAuthorization(browser, client).expect(HttpStatus.OK);
        await askForLink(browser, user.email);

        const opened = await browser
          .get(await mailedLink(user))
          .set('Accept', 'text/html')
          .expect(HttpStatus.FOUND);
        expect(pathOf(opened.headers['location'] as string)).toEqual(
          '/oauth/authorization/mfa',
        );
      }));
  });

  describe('silent login', () => {
    /** Signs the browser in to the authorization server through another client */
    const signedInBrowser = async (user: UserEntity) => {
      const first = await publicClient();
      const { browser, location } = await passwordSignIn(
        app,
        first,
        user,
        password,
        pkce,
      );
      expectCode(location);
      return browser;
    };

    it('skips the form for a client that allows it, and a signed-in browser', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const browser = await signedInBrowser(user);
        const client = await publicClient({ allowSilentLogin: true });

        const silent = await openAuthorization(browser, client).expect(
          HttpStatus.FOUND,
        );
        expectCode(silent.headers['location'] as string);
        await exchange(client, silent.headers['location'] as string);

        // A browser that never signed in still sees the form
        await openAuthorization(
          request.agent(app.getHttpServer()),
          client,
        ).expect(HttpStatus.OK);
      }));

    it('shows the form to a client that does not allow it (admin)', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const browser = await signedInBrowser(user);
        const admin = await publicClient();

        const page = await openAuthorization(browser, admin).expect(
          HttpStatus.OK,
        );
        expect(page.text).toContain('name="token"');
      }));

    it('shows the form for prompt=login', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const browser = await signedInBrowser(user);
        const client = await publicClient({ allowSilentLogin: true });

        await openAuthorization(browser, client, { prompt: 'login' }).expect(
          HttpStatus.OK,
        );
      }));

    it('asks for MFA when the sign-in had no second factor and the client requires it', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const browser = await signedInBrowser(user);
        const client = await publicClient({
          allowSilentLogin: true,
          requireMfa: true,
        });

        const silent = await openAuthorization(browser, client).expect(
          HttpStatus.FOUND,
        );
        expect(pathOf(silent.headers['location'] as string)).toEqual(
          '/oauth/authorization/mfa',
        );
      }));

    it('signs in the new session id only (no session fixation)', () =>
      managedTransaction(app, async () => {
        const user = await userFactory(app, { password });
        const client = await publicClient({ allowSilentLogin: true });

        const browser = request.agent(app.getHttpServer());
        const page = await openAuthorization(browser, client).expect(
          HttpStatus.OK,
        );
        // The session id the browser had before signing in
        const oldCookie = (page.headers['set-cookie'] as unknown as string[])
          .map((cookie) => cookie.split(';')[0])
          .join('; ');
        await askForLink(browser, user.email);
        const opened = await browser
          .get(await mailedLink(user))
          .set('Accept', 'text/html')
          .expect(HttpStatus.FOUND);
        expectCode(opened.headers['location'] as string);

        // The browser's new session is signed in; the old id is not
        await openAuthorization(browser, client).expect(HttpStatus.FOUND);
        await request(app.getHttpServer())
          .get('/oauth/authorization')
          .query({
            response_type: 'code',
            client_id: client.id,
            redirect_uri: TEST_REDIRECT_URI,
            ...pkce,
          })
          .set('Accept', 'text/html')
          .set('Cookie', oldCookie)
          .expect(HttpStatus.OK);
      }));
  });
});
