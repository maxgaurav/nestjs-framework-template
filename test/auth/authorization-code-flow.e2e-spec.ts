import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { clientFactory, type TestClient } from '../factories/client.factory.js';
import { userFactory } from '../factories/user.factory.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';
import { ClientEntity } from '../../src/databases/entities/oauth/client.entity.js';
import { AuthorizationChallengeEntity } from '../../src/databases/entities/oauth/authorization-challenge.entity.js';
import { HashEncryptService } from '../../src/auth/services/hash-encrypt/hash-encrypt.service.js';
import { AccessTokenEntity } from '../../src/databases/entities/oauth/access-token.entity.js';

/**
 * The whole browser flow: authorize → email → password → redirect with code → token exchange.
 * Before this test existed, every step past the password page was broken.
 */
describe('Authorization code flow (e2e)', () => {
  let app: NestExpressApplication;
  const password = 'Secret-password-1';
  const redirectUrl = 'http://localhost:4200/callback';
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  beforeAll(async () => {
    [app] = await basicE2eSetup();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Runs the web login and returns the final response (the redirect back to the client) */
  const loginResponse = async (
    client: ClientEntity,
    email: string,
    extraQuery: Record<string, string> = {},
    grantType: GrantTypes = GrantTypes.AuthorizationCode,
    transformToken: (token: string) => Promise<string> | string = (token) =>
      token,
  ) => {
    const browser = request.agent(app.getHttpServer());

    const loginPage = await browser
      .get('/oauth/authorization')
      .query({
        grant_type: grantType,
        client_id: client.id,
        redirect_url: redirectUrl,
        state: 'opaque-state-123',
        ...extraQuery,
      })
      .set('Accept', 'text/html')
      .expect(HttpStatus.OK);
    const token = /name="token" value="([^"]+)"/.exec(loginPage.text)?.[1];
    expect(token).toBeDefined();

    const emailStep = await browser
      .post('/oauth/authorization/password')
      .type('form')
      .set('Accept', 'text/html')
      .send({ token, email })
      .expect(HttpStatus.FOUND);

    const passwordPage = await browser
      .get(
        new URL(emailStep.headers['location'] as string, 'http://x').pathname +
          new URL(emailStep.headers['location'] as string, 'http://x').search,
      )
      .set('Accept', 'text/html')
      .expect(HttpStatus.OK);
    const passwordToken = /name="token" value="([^"]+)"/.exec(
      passwordPage.text,
    )?.[1];

    return browser
      .post('/oauth/authorization/login')
      .type('form')
      .set('Accept', 'text/html')
      .send({
        token: await transformToken(passwordToken!),
        email,
        password,
      });
  };

  /** Runs the web login and returns the redirect back to the client */
  const loginForCode = async (
    client: ClientEntity,
    email: string,
    extraQuery: Record<string, string> = {},
    grantType: GrantTypes = GrantTypes.AuthorizationCode,
  ) => {
    const login = await loginResponse(client, email, extraQuery, grantType);
    expect(login.status).toEqual(HttpStatus.FOUND);
    return new URL(login.headers['location'] as string);
  };

  const exchange = (
    client: TestClient,
    code: string,
    secret = client.plainSecret,
    extraBody: Record<string, string> = {},
  ) =>
    request(app.getHttpServer())
      .post('/oauth/token')
      .set('Accept', 'application/json')
      .send({
        grant_type: GrantTypes.AuthorizationCode,
        code,
        client_id: client.id,
        client_secret: secret,
        ...extraBody,
      });

  // Regression: `state` was read from the POST's query string and always came back empty
  it('redirects back to the client with a code and the original state', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });

      const callback = await loginForCode(client, user.email);

      expect(`${callback.origin}${callback.pathname}`).toEqual(redirectUrl);
      expect(callback.searchParams.get('code')).toEqual(expect.any(String));
      expect(callback.searchParams.get('state')).toEqual('opaque-state-123');
    }));

  // Regression: the challenge's client association was a class field, wiped after load (500)
  it('exchanges the code for tokens', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      const response = await exchange(client, code).expect(HttpStatus.CREATED);
      expect(response.body).toEqual(
        expect.objectContaining({
          type: 'Bearer',
          access_token: expect.any(String),
          refresh_token: expect.any(String),
        }),
      );
    }));

  // Regression: a used code raised SequelizeEmptyResultError (500)
  it('rejects a code that was already used', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;
      await exchange(client, code).expect(HttpStatus.CREATED);

      await exchange(client, code).expect(HttpStatus.UNPROCESSABLE_ENTITY);
    }));

  // Regression: only the client id was compared; the secret was never checked
  it('rejects the exchange with a wrong client secret', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      await exchange(client, code, 'wrong-secret').expect(
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }));

  it('rejects a code issued to another client', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const other = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      await exchange(other, code).expect(HttpStatus.UNPROCESSABLE_ENTITY);
    }));

  it('rejects an expired code, and burns it', () =>
    managedTransaction(app, async (em) => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;
      await em.nativeUpdate(
        AuthorizationChallengeEntity,
        { id: code },
        { expires_at: new Date(Date.now() - 1000) },
      );
      em.clear();

      await exchange(client, code).expect(HttpStatus.UNPROCESSABLE_ENTITY);
      em.clear();
      expect(await em.findOne(AuthorizationChallengeEntity, code)).toBeNull();
    }));

  it('gives a code 10 minutes and binds it to the redirect URI', () =>
    managedTransaction(app, async (em) => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const before = Date.now();
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;
      const after = Date.now();

      em.clear();
      const record = await em.findOneOrFail(AuthorizationChallengeEntity, code);
      expect(record.redirect_uri).toEqual(redirectUrl);
      expect(record.scopes).toEqual([]);
      const expiresAt = record.expires_at!.getTime();
      expect(expiresAt).toBeGreaterThanOrEqual(before + 10 * 60 * 1000);
      expect(expiresAt).toBeLessThanOrEqual(after + 10 * 60 * 1000);
    }));

  it.each(['redirect_uri', 'redirect_url'])(
    'accepts the code with the same %s',
    (field) =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);
        const user = await userFactory(app, { password });
        const code = (await loginForCode(client, user.email)).searchParams.get(
          'code',
        )!;

        await exchange(client, code, client.plainSecret, {
          [field]: redirectUrl,
        }).expect(HttpStatus.CREATED);
      }),
  );

  it('rejects the code with a different redirect_uri', () =>
    managedTransaction(app, async () => {
      const otherUrl = 'https://app.example.com/callback';
      const client = await clientFactory(app, GrantTypes.AuthorizationCode, {
        redirectUris: [redirectUrl, otherUrl],
      });
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      await exchange(client, code, client.plainSecret, {
        redirect_uri: otherUrl,
      }).expect(HttpStatus.UNPROCESSABLE_ENTITY);
    }));

  // Scopes are stored but unused (OAuth hardening decision 13): empty, and not in the response
  it('stores empty scopes and leaves the token response unchanged', () =>
    managedTransaction(app, async (em) => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      const response = await exchange(client, code).expect(HttpStatus.CREATED);

      expect(client.scopes).toEqual([]);
      em.clear();
      const tokens = await em.find(AccessTokenEntity, { client: client.id });
      expect(tokens.map((token) => token.scopes)).toEqual([[]]);
      expect(response.body).not.toHaveProperty('scopes');
      expect(response.body).not.toHaveProperty('scope');
    }));

  describe('authorization form token', () => {
    /**
     * Flips one bit of the ciphertext byte that encrypts plaintext[index], for both the legacy
     * format (hex, AES-CTR: byte i encrypts plaintext[i]) and v2 (iv | tag | ciphertext)
     */
    const flipBitAt = (token: string, index: number): string => {
      if (/^[0-9a-f]+$/.test(token)) {
        const bytes = Buffer.from(token, 'hex');
        bytes[index] = bytes[index]! ^ 1;
        return bytes.toString('hex');
      }
      const [version, payload] = token.split('.');
      const bytes = Buffer.from(payload!, 'base64url');
      const offset = 12 + 16 + index;
      bytes[offset] = bytes[offset]! ^ 1;
      return `${version}.${bytes.toString('base64url')}`;
    };

    // Regression: AES-CTR with a fixed IV and no integrity check. Flipping a ciphertext bit
    // flipped the same plaintext bit, so a tampered token signed in with a changed request.
    it('refuses a token with one flipped bit', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);
        const user = await userFactory(app, { password });
        const hashEncrypt = app.get(HashEncryptService);

        const login = await loginResponse(
          client,
          user.email,
          {},
          GrantTypes.AuthorizationCode,
          async (token) => {
            const plaintext = await hashEncrypt.decrypt(token);
            // Inside the state value, so the JSON stays valid: 'o' becomes 'n'
            return flipBitAt(token, plaintext.indexOf('opaque-state'));
          },
        );

        // Refused: the web form sends the user back to the password step, never to the client
        const location = String(login.headers['location'] ?? '');
        expect(location.startsWith(redirectUrl)).toBe(false);
        expect(location).not.toContain('code=');
      }));

    it('refuses a form token past its 30 minutes', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);
        const user = await userFactory(app, { password });
        const hashEncrypt = app.get(HashEncryptService);

        const login = await loginResponse(
          client,
          user.email,
          {},
          GrantTypes.AuthorizationCode,
          // The same request, encrypted as one that expired a second ago
          async (token) =>
            hashEncrypt.encrypt(await hashEncrypt.decrypt(token), {
              ttlMs: -1000,
            }),
        );

        const location = String(login.headers['location'] ?? '');
        expect(location.startsWith(redirectUrl)).toBe(false);
        expect(location).not.toContain('code=');
      }));
  });

  describe('PKCE', () => {
    const pkceCode = async (client?: ClientEntity): Promise<string> => {
      client ??= await clientFactory(app, GrantTypes.PKCE);
      const user = await userFactory(app, { password });
      const callback = await loginForCode(
        client,
        user.email,
        { code_challenge: challenge, algorithm: 'sha256' },
        GrantTypes.PKCE,
      );
      return callback.searchParams.get('code')!;
    };

    const pkceExchange = (
      code: string,
      codeVerifier: string,
      extraBody: Record<string, string> = {},
    ) =>
      request(app.getHttpServer())
        .post('/oauth/token')
        .set('Accept', 'application/json')
        .send({
          grant_type: GrantTypes.PKCE,
          code,
          code_verifier: codeVerifier,
          ...extraBody,
        });

    // Regression: the challenge's user/client associations were wiped after load
    it('exchanges the code with the matching verifier', () =>
      managedTransaction(app, async () => {
        const response = await pkceExchange(await pkceCode(), verifier).expect(
          HttpStatus.CREATED,
        );
        expect(response.body.access_token).toEqual(expect.any(String));
      }));

    it('rejects a wrong verifier', () =>
      managedTransaction(app, async () => {
        await pkceExchange(
          await pkceCode(),
          randomBytes(32).toString('base64url'),
        ).expect(HttpStatus.UNPROCESSABLE_ENTITY);
      }));

    it('rejects a code that was already used', () =>
      managedTransaction(app, async () => {
        const code = await pkceCode();
        await pkceExchange(code, verifier).expect(HttpStatus.CREATED);

        await pkceExchange(code, verifier).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }));

    it('works for a public client and accepts its own client_id', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE, {
          isPublic: true,
        });
        expect(client.secret).toBeNull();

        await pkceExchange(await pkceCode(client), verifier, {
          client_id: client.id,
        }).expect(HttpStatus.CREATED);
      }));

    it("rejects the code with another client's client_id", () =>
      managedTransaction(app, async () => {
        const other = await clientFactory(app, GrantTypes.PKCE);

        await pkceExchange(await pkceCode(), verifier, {
          client_id: other.id,
        }).expect(HttpStatus.UNPROCESSABLE_ENTITY);
      }));
  });

  describe('redirect URI registration', () => {
    /** The first page of the flow; only a valid request gets the login form */
    const authorize = (client: ClientEntity, query: Record<string, string>) =>
      request(app.getHttpServer())
        .get('/oauth/authorization')
        .query({
          grant_type: client.grant_type,
          client_id: client.id,
          redirect_url: redirectUrl,
          state: 'state',
          ...query,
        })
        .set('Accept', 'text/html');

    const expectRefused = (response: request.Response) => {
      expect(response.status).toEqual(HttpStatus.BAD_REQUEST);
      expect(response.headers['location']).toBeUndefined();
      expect(response.text).not.toContain('name="token"');
    };

    it('sends the code to whichever registered URI was asked for', () =>
      managedTransaction(app, async () => {
        const second = 'com.example.app:/oauth/callback';
        const client = await clientFactory(app, GrantTypes.AuthorizationCode, {
          redirectUris: [redirectUrl, second],
        });
        const user = await userFactory(app, { password });

        const callback = await loginForCode(client, user.email, {
          redirect_url: second,
        });

        expect(callback.protocol).toEqual('com.example.app:');
        expect(callback.pathname).toEqual('/oauth/callback');
        expect(callback.searchParams.get('code')).toEqual(expect.any(String));
      }));

    it.each([
      `${redirectUrl}/`,
      `${redirectUrl}?next=/admin`,
      'http://localhost:4200/Callback',
      'http://127.0.0.1:4200/callback',
    ])('refuses %s, which differs from the registered URI', (url) =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);
        expectRefused(await authorize(client, { redirect_url: url }));
      }),
    );

    it('refuses every redirect URI for a client with none registered', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode, {
          redirectUris: [],
        });
        expectRefused(await authorize(client, {}));
      }));

    it("refuses a grant_type that is not the client's", () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);
        expectRefused(
          await authorize(client, {
            grant_type: GrantTypes.PKCE,
            code_challenge: challenge,
            algorithm: 'sha256',
          }),
        );
      }));

    const attackerUrl = 'https://attacker.example/callback';

    // Regression: redirect_url was never checked against the client. A link with a real PKCE
    // client id, the attacker's URL and the attacker's code_challenge sent the victim's code to
    // the attacker after a normal sign-in, and the attacker redeemed it with their own verifier.
    it('never serves the login page for an unregistered redirect URI (PKCE takeover)', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE);
        const attackerVerifier = randomBytes(32).toString('base64url');

        const response = await request(app.getHttpServer())
          .get('/oauth/authorization')
          .query({
            grant_type: GrantTypes.PKCE,
            client_id: client.id,
            redirect_url: attackerUrl,
            code_challenge: createHash('sha256')
              .update(attackerVerifier)
              .digest('base64url'),
            algorithm: 'sha256',
            state: 'attacker-state',
          })
          .set('Accept', 'text/html');

        expect(response.status).toEqual(HttpStatus.BAD_REQUEST);
        expect(response.headers['location']).toBeUndefined();
        expect(response.text).not.toContain('name="token"');
      }));
  });
});
