import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { clientFactory, type TestClient } from '../factories/client.factory.js';
import { userFactory } from '../factories/user.factory.js';
import {
  GrantTypes,
  TokenGrantTypes,
} from '../../src/auth/grant-types/grant-type-implementation.js';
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
    transformToken: (token: string) => Promise<string> | string = (token) =>
      token,
  ) => {
    const browser = request.agent(app.getHttpServer());

    const loginPage = await browser
      .get('/oauth/authorization')
      .query({
        response_type: 'code',
        client_id: client.id,
        redirect_uri: redirectUrl,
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
  ) => {
    const login = await loginResponse(client, email, extraQuery);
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
      .send({
        grant_type: TokenGrantTypes.AuthorizationCode,
        code,
        redirect_uri: redirectUrl,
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

      const response = await exchange(client, code).expect(HttpStatus.OK);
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
      await exchange(client, code).expect(HttpStatus.OK);

      expect(
        (await exchange(client, code).expect(HttpStatus.BAD_REQUEST)).body
          .error,
      ).toEqual('invalid_grant');
    }));

  // Regression: only the client id was compared; the secret was never checked
  it('rejects the exchange with a wrong client secret', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      const response = await exchange(client, code, 'wrong-secret').expect(
        HttpStatus.UNAUTHORIZED,
      );
      expect(response.body.error).toEqual('invalid_client');
    }));

  it('rejects a code issued to another client', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const other = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      await exchange(other, code).expect(HttpStatus.BAD_REQUEST);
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

      await exchange(client, code).expect(HttpStatus.BAD_REQUEST);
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

  // RFC 6749 §4.1.3: required when the authorization request had one (ours always do)
  it('requires the redirect_uri the code was issued for', () =>
    managedTransaction(app, async () => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      const response = await exchange(client, code, client.plainSecret, {
        redirect_uri: '',
      }).expect(HttpStatus.BAD_REQUEST);
      expect(response.body.error).toEqual('invalid_request');
    }));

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
      }).expect(HttpStatus.BAD_REQUEST);
    }));

  // Scopes are stored but unused (OAuth hardening decision 13): empty, and not in the response
  it('stores empty scopes and leaves the token response unchanged', () =>
    managedTransaction(app, async (em) => {
      const client = await clientFactory(app, GrantTypes.AuthorizationCode);
      const user = await userFactory(app, { password });
      const code = (await loginForCode(client, user.email)).searchParams.get(
        'code',
      )!;

      const response = await exchange(client, code).expect(HttpStatus.OK);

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
    const pkceQuery = {
      code_challenge: challenge,
      code_challenge_method: 'S256',
    };
    /** A code issued with the S256 challenge, by default to a public PKCE client */
    const pkceCode = async (
      client?: TestClient,
    ): Promise<{ client: TestClient; code: string }> => {
      client ??= await clientFactory(app, GrantTypes.PKCE, { isPublic: true });
      const user = await userFactory(app, { password });
      const callback = await loginForCode(client, user.email, pkceQuery);
      return { client, code: callback.searchParams.get('code')! };
    };

    const pkceExchange = (
      client: TestClient,
      code: string,
      codeVerifier: string,
    ) =>
      request(app.getHttpServer())
        .post('/oauth/token')
        .type('form')
        .send({
          grant_type: TokenGrantTypes.AuthorizationCode,
          code,
          redirect_uri: redirectUrl,
          code_verifier: codeVerifier,
          client_id: client.id,
          ...(client.plainSecret ? { client_secret: client.plainSecret } : {}),
        });

    // Regression: the challenge's user/client associations were wiped after load
    it('exchanges the code with the matching verifier', () =>
      managedTransaction(app, async () => {
        const { client, code } = await pkceCode();
        const response = await pkceExchange(client, code, verifier).expect(
          HttpStatus.OK,
        );
        expect(response.body.access_token).toEqual(expect.any(String));
      }));

    it('rejects a wrong verifier', () =>
      managedTransaction(app, async () => {
        const { client, code } = await pkceCode();
        const response = await pkceExchange(
          client,
          code,
          randomBytes(32).toString('base64url'),
        ).expect(HttpStatus.BAD_REQUEST);
        expect(response.body.error).toEqual('invalid_grant');
      }));

    it('rejects the code without a verifier', () =>
      managedTransaction(app, async () => {
        const { client, code } = await pkceCode();
        const response = await request(app.getHttpServer())
          .post('/oauth/token')
          .send({
            grant_type: TokenGrantTypes.AuthorizationCode,
            code,
            redirect_uri: redirectUrl,
            client_id: client.id,
          })
          .expect(HttpStatus.BAD_REQUEST);
        expect(response.body.error).toEqual('invalid_grant');
      }));

    it('rejects a code that was already used', () =>
      managedTransaction(app, async () => {
        const { client, code } = await pkceCode();
        await pkceExchange(client, code, verifier).expect(HttpStatus.OK);

        await pkceExchange(client, code, verifier).expect(
          HttpStatus.BAD_REQUEST,
        );
      }));

    it('makes a confidential PKCE client authenticate too', () =>
      managedTransaction(app, async () => {
        const { client, code } = await pkceCode(
          await clientFactory(app, GrantTypes.PKCE),
        );
        expect(client.plainSecret).toEqual(expect.any(String));

        const response = await pkceExchange(
          Object.assign(client, { plainSecret: null }),
          code,
          verifier,
        ).expect(HttpStatus.UNAUTHORIZED);
        expect(response.body.error).toEqual('invalid_client');
      }));

    it("rejects the code with another client's client_id", () =>
      managedTransaction(app, async () => {
        const { code } = await pkceCode();
        const other = await clientFactory(app, GrantTypes.PKCE, {
          isPublic: true,
        });

        const response = await pkceExchange(other, code, verifier).expect(
          HttpStatus.BAD_REQUEST,
        );
        expect(response.body.error).toEqual('invalid_grant');
      }));
  });

  describe('redirect URI registration', () => {
    /** The first page of the flow; only a valid request gets the login form */
    const authorize = (client: ClientEntity, query: Record<string, string>) =>
      request(app.getHttpServer())
        .get('/oauth/authorization')
        .query({
          response_type: 'code',
          client_id: client.id,
          redirect_uri: redirectUrl,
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
          redirect_uri: second,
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
        expectRefused(await authorize(client, { redirect_uri: url }));
      }),
    );

    it('refuses every redirect URI for a client with none registered', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.AuthorizationCode, {
          redirectUris: [],
        });
        expectRefused(await authorize(client, {}));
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
            response_type: 'code',
            client_id: client.id,
            redirect_uri: attackerUrl,
            code_challenge: createHash('sha256')
              .update(attackerVerifier)
              .digest('base64url'),
            code_challenge_method: 'S256',
            state: 'attacker-state',
          })
          .set('Accept', 'text/html');

        expect(response.status).toEqual(HttpStatus.BAD_REQUEST);
        expect(response.headers['location']).toBeUndefined();
        expect(response.text).not.toContain('name="token"');
      }));
  });
});
