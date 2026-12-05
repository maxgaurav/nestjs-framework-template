import { vi } from 'vitest';
import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { userFactory } from '../factories/user.factory.js';
import { clientFactory, type TestClient } from '../factories/client.factory.js';
import { UserEntity } from '../../src/databases/entities/user.entity.js';
import {
  ClientRepository,
  hashClientSecret,
} from '../../src/repositories/client/client.repository.js';
import { ClientEntity } from '../../src/databases/entities/oauth/client.entity.js';
import {
  GrantTypes,
  TokenGrantTypes,
} from '../../src/auth/grant-types/grant-type-implementation.js';
import { hash as hashBcrypt } from 'bcrypt';
import { createHmac } from 'node:crypto';
import { AuthService } from '../../src/auth/services/auth/auth.service.js';
import { RefreshTokenEntity } from '../../src/databases/entities/oauth/refresh-token.entity.js';
import { AccessTokenEntity } from '../../src/databases/entities/oauth/access-token.entity.js';
import { AccessTokenRepository } from '../../src/repositories/access-token/access-token.repository.js';
import { MikroORM, RequestContext } from '@mikro-orm/core';
import type { ClientRegistration } from '../../src/repositories/client/client.repository.js';

describe('OAuth token endpoints (e2e)', () => {
  let app: NestExpressApplication;
  const password = 'Secret-password-1';

  beforeAll(async () => {
    [app] = await basicE2eSetup();
  });

  afterAll(async () => {
    await app.close();
  });

  const passwordGrant = (client: TestClient, user: UserEntity) =>
    request(app.getHttpServer())
      .post('/oauth/token')
      .set('Accept', 'application/json')
      .send({
        grant_type: GrantTypes.ImplicitPassword,
        client_id: client.id,
        client_secret: client.plainSecret,
        email: user.email,
        password,
      });

  /** The token row id a bearer token was signed for */
  const tokenId = (token: string) =>
    Buffer.from(token.split('.')[1] ?? '', 'base64url').toString();
  const authenticates = async (accessToken: string) =>
    (await app.get(AuthService).findUserByToken(accessToken)) !== null;
  const DAY = 24 * 60 * 60 * 1000;

  describe('per-client token lifetimes', () => {
    /** Signs in with a password client registered with these lifetimes */
    const signIn = async (registration: ClientRegistration = {}) => {
      const client = await clientFactory(
        app,
        GrantTypes.ImplicitPassword,
        registration,
      );
      const user = await userFactory(app, { password });
      const response = await passwordGrant(client, user).expect(HttpStatus.OK);
      return response.body as {
        access_token: string;
        refresh_token: string;
        expires_at: string | null;
      };
    };
    const daysFromNow = (date: Date | string | null) =>
      date === null
        ? null
        : Math.round((new Date(date).getTime() - Date.now()) / DAY);

    it('expires both tokens in 30 days by default', () =>
      managedTransaction(app, async (em) => {
        const tokens = await signIn();

        const accessToken = await em.findOneOrFail(
          AccessTokenEntity,
          tokenId(tokens.access_token),
        );
        const refreshToken = await em.findOneOrFail(
          RefreshTokenEntity,
          tokenId(tokens.refresh_token),
        );
        expect(daysFromNow(tokens.expires_at)).toEqual(30);
        expect(daysFromNow(accessToken.expires_at)).toEqual(30);
        expect(daysFromNow(refreshToken.expires_at)).toEqual(30);
      }));

    it('issues tokens that never expire for a client without lifetimes', () =>
      managedTransaction(app, async (em) => {
        const tokens = await signIn({ accessTtl: null, refreshTtl: null });

        expect(tokens.expires_at).toBeNull();
        const refreshToken = await em.findOneOrFail(
          RefreshTokenEntity,
          tokenId(tokens.refresh_token),
        );
        expect(refreshToken.expires_at).toBeNull();
        expect(await authenticates(tokens.access_token)).toBe(true);
      }));

    it('refuses an access token once its lifetime has passed', () =>
      managedTransaction(app, async () => {
        const tokens = await signIn({ accessTtl: 1 });
        expect(await authenticates(tokens.access_token)).toBe(true);

        // Only Date moves on: a real wait races wall-clock corrections
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
          vi.setSystemTime(Date.now() + 2000);
          expect(await authenticates(tokens.access_token)).toBe(false);
        } finally {
          vi.useRealTimers();
        }
      }));
  });

  describe('POST /oauth/token (password grant)', () => {
    it('issues tokens for an active password client and valid credentials', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });

        const response = await passwordGrant(client, user).expect(
          HttpStatus.OK,
        );
        expect(response.body).toEqual(
          expect.objectContaining({
            type: 'Bearer',
            access_token: expect.any(String),
            refresh_token: expect.any(String),
          }),
        );
      }));

    it('upgrades a bcrypt password hash to argon2id on sign-in', () =>
      managedTransaction(app, async (em) => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });
        const bcryptHash = await hashBcrypt(password, 4);
        user.password = bcryptHash;
        await em.flush();
        const storedHash = async () => {
          em.clear();
          return (await em.findOneOrFail(UserEntity, user.id)).password;
        };

        // A wrong password never rehashes
        await request(app.getHttpServer())
          .post('/oauth/token')
          .set('Accept', 'application/json')
          .send({
            grant_type: GrantTypes.ImplicitPassword,
            client_id: client.id,
            client_secret: client.plainSecret,
            email: user.email,
            password: 'Wrong-password-1',
          })
          .expect(HttpStatus.UNPROCESSABLE_ENTITY);
        expect(await storedHash()).toEqual(bcryptHash);

        await passwordGrant(client, user).expect(HttpStatus.OK);
        expect(await storedHash()).toMatch(/^\$argon2id\$v=19\$/);
        // ...and the new hash works
        await passwordGrant(client, user).expect(HttpStatus.OK);
      }));

    it('marks successful and failed token responses as not cacheable', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });

        for (const response of [
          await passwordGrant(client, user).expect(HttpStatus.OK),
          await passwordGrant(
            Object.assign(client, { plainSecret: 'wrong' }),
            user,
          ).expect(HttpStatus.UNPROCESSABLE_ENTITY),
          await request(app.getHttpServer())
            .post('/oauth/token')
            .set('Accept', 'application/json')
            .send({})
            .expect(HttpStatus.BAD_REQUEST),
        ]) {
          expect(response.headers['cache-control']).toEqual('no-store');
          expect(response.headers['pragma']).toEqual('no-cache');
        }
      }));

    it('stores only the hash of the client secret', () =>
      managedTransaction(app, async (em) => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        em.clear();
        const stored = await em.findOneOrFail(ClientEntity, client.id);

        expect(stored.secret).not.toEqual(client.plainSecret);
        expect(stored.secret).toEqual(hashClientSecret(client.plainSecret!));
      }));

    it('rejects a revoked client', () =>
      managedTransaction(app, async (em) => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        app.get(ClientRepository).revoke(client);
        await em.flush();
        const user = await userFactory(app, { password });

        await passwordGrant(client, user).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }));

    it.each([GrantTypes.AuthorizationCode, GrantTypes.PKCE])(
      'rejects a client registered for the %s grant',
      (grantType) =>
        managedTransaction(app, async () => {
          const client = await clientFactory(app, grantType);
          const user = await userFactory(app, { password });

          await passwordGrant(client, user).expect(
            HttpStatus.UNPROCESSABLE_ENTITY,
          );
        }),
    );

    it('rejects a wrong password', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password: 'another-password' });

        await passwordGrant(client, user).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }));
  });

  it('loads an active access token with its client and user', () =>
    managedTransaction(app, async (em) => {
      const client = await clientFactory(app, GrantTypes.ImplicitPassword);
      const user = await userFactory(app, { password });
      await passwordGrant(client, user).expect(HttpStatus.OK);

      em.clear();
      const issued = await em.findOne(AccessTokenEntity, { user: user.id });
      expect(issued).not.toBeNull();

      const active = await app
        .get(AccessTokenRepository)
        .findForActiveState(issued!.id);
      expect(active?.client.id).toEqual(client.id);
      expect(active?.user?.$.email).toEqual(user.email);
    }));

  describe('bearer token signatures', () => {
    const decodeHeader = (token: string) =>
      JSON.parse(
        Buffer.from(token.split('.')[0] ?? '', 'base64url').toString(),
      ) as { alg: string; kid?: string };

    it('issues RS512 access and refresh tokens with a kid', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });
        const response = await passwordGrant(client, user).expect(
          HttpStatus.OK,
        );

        for (const token of [
          response.body.access_token as string,
          response.body.refresh_token as string,
        ]) {
          expect(decodeHeader(token)).toEqual(
            expect.objectContaining({ alg: 'RS512', kid: expect.any(String) }),
          );
        }
      }));

    // Regression: tokens were signed HS256 with the (empty) private key file as the secret, so
    // anyone could produce a valid signature
    it('rejects a token signed HS256 with an empty secret', () =>
      managedTransaction(app, async (em) => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });
        await passwordGrant(client, user).expect(HttpStatus.OK);
        const issued = await em.findOne(AccessTokenEntity, { user: user.id });

        const encode = (value: object | string) =>
          Buffer.from(
            typeof value === 'string' ? value : JSON.stringify(value),
          ).toString('base64url');
        const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(issued!.id)}`;
        const forged = `${unsigned}.${createHmac('sha256', '').update(unsigned).digest('base64url')}`;

        await expect(
          app.get(AuthService).findUserByToken(forged),
        ).rejects.toThrow();
      }));
  });

  describe('POST /oauth/token (refresh_token grant)', () => {
    const refreshGrant = (client: TestClient, refreshToken: string) =>
      request(app.getHttpServer())
        .post('/oauth/token')
        .set('Accept', 'application/json')
        .send({
          grant_type: TokenGrantTypes.RefreshToken,
          refresh_token: refreshToken,
          client_id: client.id,
          client_secret: client.plainSecret,
        });

    const issueTokens = async (registration: ClientRegistration = {}) => {
      const client = await clientFactory(
        app,
        GrantTypes.ImplicitPassword,
        registration,
      );
      const user = await userFactory(app, { password });
      const response = await passwordGrant(client, user).expect(HttpStatus.OK);
      return {
        client,
        user,
        accessToken: response.body.access_token as string,
        refreshToken: response.body.refresh_token as string,
      };
    };

    it('issues a new token pair', () =>
      managedTransaction(app, async () => {
        const { client, refreshToken } = await issueTokens();

        const response = await refreshGrant(client, refreshToken).expect(
          HttpStatus.OK,
        );

        expect(response.body).toEqual(
          expect.objectContaining({
            type: 'Bearer',
            access_token: expect.any(String),
            refresh_token: expect.any(String),
          }),
        );
        expect(response.body.refresh_token).not.toEqual(refreshToken);
      }));

    it('rotates: the used access token stops working, the new one works', () =>
      managedTransaction(app, async () => {
        const { client, accessToken, refreshToken } = await issueTokens();
        expect(await authenticates(accessToken)).toBe(true);

        const rotated = await refreshGrant(client, refreshToken).expect(
          HttpStatus.OK,
        );

        expect(await authenticates(accessToken)).toBe(false);
        expect(await authenticates(rotated.body.access_token as string)).toBe(
          true,
        );
      }));

    it('answers a reuse within the grace window with the same new pair', () =>
      managedTransaction(app, async () => {
        const { client, refreshToken } = await issueTokens();
        const first = await refreshGrant(client, refreshToken).expect(
          HttpStatus.OK,
        );

        const again = await refreshGrant(client, refreshToken).expect(
          HttpStatus.OK,
        );

        expect(tokenId(again.body.access_token as string)).toEqual(
          tokenId(first.body.access_token as string),
        );
        expect(tokenId(again.body.refresh_token as string)).toEqual(
          tokenId(first.body.refresh_token as string),
        );
      }));

    it('revokes the whole family when a rotated token is reused after the grace window', () =>
      managedTransaction(app, async (em) => {
        const { client, refreshToken } = await issueTokens();
        const successor = await refreshGrant(client, refreshToken).expect(
          HttpStatus.OK,
        );
        await em.execute(
          `update oauth_refresh_tokens set rotated_at = now() - interval '31 seconds' where id = ?`,
          [tokenId(refreshToken)],
        );

        expect(
          (
            await refreshGrant(client, refreshToken).expect(
              HttpStatus.BAD_REQUEST,
            )
          ).body,
        ).toEqual({
          error: 'invalid_grant',
          error_description: expect.any(String),
        });

        // The successor pair, which a thief may hold, is revoked too
        expect(await authenticates(successor.body.access_token as string)).toBe(
          false,
        );
        await refreshGrant(
          client,
          successor.body.refresh_token as string,
        ).expect(HttpStatus.BAD_REQUEST);
      }));

    // Regression: consumeToken gave the access token the refresh lifetime and vice versa
    it("gives the new tokens their own lifetimes, from the client's", () =>
      managedTransaction(app, async (em) => {
        const { client, refreshToken } = await issueTokens({
          accessTtl: DAY / 1000,
          refreshTtl: (2 * DAY) / 1000,
        });
        const rotated = await refreshGrant(client, refreshToken).expect(
          HttpStatus.OK,
        );

        em.clear();
        const accessToken = await em.findOneOrFail(
          AccessTokenEntity,
          tokenId(rotated.body.access_token as string),
        );
        const newRefresh = await em.findOneOrFail(
          RefreshTokenEntity,
          tokenId(rotated.body.refresh_token as string),
        );

        const accessLifetime = accessToken.expires_at!.getTime() - Date.now();
        const refreshLifetime = newRefresh.expires_at!.getTime() - Date.now();
        expect(Math.round(accessLifetime / DAY)).toEqual(1);
        expect(Math.round(refreshLifetime / DAY)).toEqual(2);
        expect(rotated.body.expires_at).toEqual(
          accessToken.expires_at!.toISOString(),
        );
      }));

    // Regression: a refresh token could be redeemed with any client's credentials
    it('rejects a refresh token presented by another client', () =>
      managedTransaction(app, async () => {
        const { refreshToken } = await issueTokens();
        const otherClient = await clientFactory(
          app,
          GrantTypes.ImplicitPassword,
        );

        const response = await refreshGrant(otherClient, refreshToken).expect(
          HttpStatus.BAD_REQUEST,
        );
        expect(response.body.error).toEqual('invalid_grant');
      }));

    it('rejects a client revoked after the tokens were issued', () =>
      managedTransaction(app, async (em) => {
        const { client, refreshToken } = await issueTokens();
        app.get(ClientRepository).revoke(client);
        await em.flush();

        // A revoked client no longer authenticates
        const response = await refreshGrant(client, refreshToken).expect(
          HttpStatus.UNAUTHORIZED,
        );
        expect(response.body.error).toEqual('invalid_client');
      }));

    it('rejects a malformed or forged refresh token without a server error', () =>
      managedTransaction(app, async () => {
        const { client } = await issueTokens();

        const response = await refreshGrant(client, 'not-a-jwt').expect(
          HttpStatus.BAD_REQUEST,
        );
        expect(response.body.error).toEqual('invalid_grant');
      }));

    it('requires the refresh token for this grant', () =>
      managedTransaction(app, async () => {
        const { client } = await issueTokens();

        const response = await request(app.getHttpServer())
          .post('/oauth/token')
          .set('Accept', 'application/json')
          .send({
            grant_type: TokenGrantTypes.RefreshToken,
            client_id: client.id,
            client_secret: client.plainSecret,
          })
          .expect(HttpStatus.BAD_REQUEST);
        expect(response.body).toEqual({
          error: 'invalid_request',
          error_description: expect.stringContaining('refresh_token'),
        });
      }));

    // Real commits: with the test transaction, both requests would share one connection and the
    // row lock could not make the second one wait
    it('gives two parallel refreshes with the same token the same new pair', async () => {
      const orm = app.get(MikroORM);
      let client!: TestClient;
      let user!: UserEntity;
      await RequestContext.create(orm.em.fork(), async () => {
        client = await clientFactory(app, GrantTypes.ImplicitPassword);
        user = await userFactory(app, { password });
      });
      try {
        const issued = await passwordGrant(client, user).expect(HttpStatus.OK);
        const refreshToken = issued.body.refresh_token as string;

        const [one, two] = await Promise.all([
          refreshGrant(client, refreshToken),
          refreshGrant(client, refreshToken),
        ]);

        expect([one.status, two.status]).toEqual([
          HttpStatus.OK,
          HttpStatus.OK,
        ]);
        expect(tokenId(one.body.refresh_token as string)).toEqual(
          tokenId(two.body.refresh_token as string),
        );
        expect(tokenId(one.body.access_token as string)).toEqual(
          tokenId(two.body.access_token as string),
        );
      } finally {
        // Tokens go with the client and user (ON DELETE CASCADE)
        const em = orm.em.fork();
        await em.nativeDelete(UserEntity, { id: user.id });
        await em.nativeDelete(ClientEntity, { id: client.id });
      }
    });

    it('no longer serves the dedicated POST /oauth/refresh endpoint', async () => {
      await request(app.getHttpServer())
        .post('/oauth/refresh')
        .set('Accept', 'application/json')
        .send({})
        .expect(HttpStatus.NOT_FOUND);
    });
  });
});
