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
import { HASH_SECRETS_SQL } from '../../src/databases/migrations/20261204011503-HashOauthClientSecrets.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';
import { hash as hashBcrypt } from 'bcrypt';
import { createHmac } from 'node:crypto';
import { AuthService } from '../../src/auth/services/auth/auth.service.js';
import { RefreshTokenEntity } from '../../src/databases/entities/oauth/refresh-token.entity.js';
import { AccessTokenEntity } from '../../src/databases/entities/oauth/access-token.entity.js';
import { AccessTokenRepository } from '../../src/repositories/access-token/access-token.repository.js';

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

  describe('POST /oauth/token (password grant)', () => {
    it('issues tokens for an active password client and valid credentials', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });

        const response = await passwordGrant(client, user).expect(
          HttpStatus.CREATED,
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

        await passwordGrant(client, user).expect(HttpStatus.CREATED);
        expect(await storedHash()).toMatch(/^\$argon2id\$v=19\$/);
        // ...and the new hash works
        await passwordGrant(client, user).expect(HttpStatus.CREATED);
      }));

    it('marks successful and failed token responses as not cacheable', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });

        for (const response of [
          await passwordGrant(client, user).expect(HttpStatus.CREATED),
          await passwordGrant(
            Object.assign(client, { plainSecret: 'wrong' }),
            user,
          ).expect(HttpStatus.UNPROCESSABLE_ENTITY),
          await request(app.getHttpServer())
            .post('/oauth/token')
            .set('Accept', 'application/json')
            .send({})
            .expect(HttpStatus.UNPROCESSABLE_ENTITY),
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

    // A client from before the HashOauthClientSecrets migration had its plain secret stored;
    // the migration hashes it in place and the client keeps its secret
    it('authenticates a client whose plain secret was hashed by the migration', () =>
      managedTransaction(app, async (em) => {
        const client = await clientFactory(app, GrantTypes.ImplicitPassword);
        const user = await userFactory(app, { password });
        client.secret = client.plainSecret;
        await em.flush();
        await passwordGrant(client, user).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );

        // Twice: running the migration again (after a rollback) must not hash the hash
        await em.execute(HASH_SECRETS_SQL);
        await em.execute(HASH_SECRETS_SQL);
        // The managed client still holds the plain secret
        em.clear();

        await passwordGrant(client, user).expect(HttpStatus.CREATED);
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
      await passwordGrant(client, user).expect(HttpStatus.CREATED);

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
          HttpStatus.CREATED,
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
        await passwordGrant(client, user).expect(HttpStatus.CREATED);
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
    const DAY = 24 * 60 * 60 * 1000;

    const refreshGrant = (client: TestClient, refreshToken: string) =>
      request(app.getHttpServer())
        .post('/oauth/token')
        .set('Accept', 'application/json')
        .send({
          grant_type: GrantTypes.RefreshToken,
          refresh_token: refreshToken,
          client_id: client.id,
          client_secret: client.plainSecret,
        });

    const issueTokens = async () => {
      const client = await clientFactory(app, GrantTypes.ImplicitPassword);
      const user = await userFactory(app, { password });
      const response = await passwordGrant(client, user).expect(
        HttpStatus.CREATED,
      );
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
          HttpStatus.CREATED,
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

    it('rotates: the used refresh token and its access token stop working', () =>
      managedTransaction(app, async (em) => {
        const { client, user, refreshToken } = await issueTokens();
        await refreshGrant(client, refreshToken).expect(HttpStatus.CREATED);

        await refreshGrant(client, refreshToken).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
        // only the new access token is left for the user
        expect(await em.count(AccessTokenEntity, { user: user.id })).toEqual(1);
      }));

    // Regression: consumeToken gave the access token the refresh lifetime and vice versa
    it('gives the new tokens their own lifetimes', () =>
      managedTransaction(app, async (em) => {
        const { client, user, refreshToken } = await issueTokens();
        await refreshGrant(client, refreshToken).expect(HttpStatus.CREATED);

        em.clear();
        const accessToken = await em.findOneOrFail(AccessTokenEntity, {
          user: user.id,
        });
        const newRefresh = await em.findOneOrFail(RefreshTokenEntity, {
          accessToken: accessToken.id,
        });

        const accessLifetime = accessToken.expires_at!.getTime() - Date.now();
        const refreshLifetime = newRefresh.expires_at!.getTime() - Date.now();
        expect(Math.round(accessLifetime / DAY)).toEqual(30);
        expect(Math.round(refreshLifetime / DAY)).toEqual(60);
      }));

    // Regression: a refresh token could be redeemed with any client's credentials
    it('rejects a refresh token presented by another client', () =>
      managedTransaction(app, async () => {
        const { refreshToken } = await issueTokens();
        const otherClient = await clientFactory(
          app,
          GrantTypes.ImplicitPassword,
        );

        await refreshGrant(otherClient, refreshToken).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }));

    it('rejects a client revoked after the tokens were issued', () =>
      managedTransaction(app, async (em) => {
        const { client, refreshToken } = await issueTokens();
        app.get(ClientRepository).revoke(client);
        await em.flush();

        await refreshGrant(client, refreshToken).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }));

    it('rejects a malformed or forged refresh token without a server error', () =>
      managedTransaction(app, async () => {
        const { client } = await issueTokens();

        await refreshGrant(client, 'not-a-jwt').expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }));

    it('requires the refresh token for this grant', () =>
      managedTransaction(app, async () => {
        const { client } = await issueTokens();

        const response = await request(app.getHttpServer())
          .post('/oauth/token')
          .set('Accept', 'application/json')
          .send({
            grant_type: GrantTypes.RefreshToken,
            client_id: client.id,
            client_secret: client.plainSecret,
          })
          .expect(HttpStatus.UNPROCESSABLE_ENTITY);
        expect(response.body.errors.refresh_token).toBeDefined();
      }));

    it('no longer serves the dedicated POST /oauth/refresh endpoint', async () => {
      await request(app.getHttpServer())
        .post('/oauth/refresh')
        .set('Accept', 'application/json')
        .send({})
        .expect(HttpStatus.NOT_FOUND);
    });
  });
});
