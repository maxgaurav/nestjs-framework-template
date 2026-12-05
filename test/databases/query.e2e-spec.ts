import { randomUUID } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { EntityManager } from '@mikro-orm/postgresql';
import { faker } from '@faker-js/faker';
import request from 'supertest';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { QueryProbeModule } from './query-probe.module.js';
import { UserEntity } from '../../src/databases/entities/user.entity.js';
import { ClientEntity } from '../../src/databases/entities/oauth/client.entity.js';
import { AccessTokenEntity } from '../../src/databases/entities/oauth/access-token.entity.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';
import { whereExists } from '../../src/databases/query/where-exists.js';

describe('Queries (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    [app] = await basicE2eSetup({ rootModule: QueryProbeModule });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('pagination', () => {
    const domain = () => `${faker.string.alphanumeric(12).toLowerCase()}.test`;
    const seedUsers = async (em: EntityManager, at: string, count: number) => {
      const emails = Array.from(
        { length: count },
        (_, i) => `user-${String(i).padStart(2, '0')}@${at}`,
      );
      emails.forEach((email) => em.create(UserEntity, { email }));
      await em.flush();
      return emails;
    };
    const index = (query: Record<string, unknown>) =>
      request(app.getHttpServer()).get('/query-probe/users').query(query);

    it('returns a page with its position and totals', () =>
      managedTransaction(app, async (em) => {
        const at = domain();
        const emails = await seedUsers(em, at, 25);

        const response = await index({
          domain: at,
          page: 2,
          offset: 10,
        }).expect(HttpStatus.OK);

        expect(response.body).toEqual({
          page: 2,
          nextPage: 3,
          prevPage: 1,
          offset: 10,
          totalItems: 25,
          itemCount: 10,
          totalPages: 3,
          items: emails.slice(10, 20),
        });
      }));

    it('returns the last, partial page', () =>
      managedTransaction(app, async (em) => {
        const at = domain();
        const emails = await seedUsers(em, at, 25);

        const response = await index({
          domain: at,
          page: 3,
          offset: 10,
        }).expect(HttpStatus.OK);

        expect(response.body).toEqual(
          expect.objectContaining({
            nextPage: null,
            itemCount: 5,
            items: emails.slice(20),
          }),
        );
      }));

    it('defaults to the first page of 10', () =>
      managedTransaction(app, async (em) => {
        const at = domain();
        await seedUsers(em, at, 12);

        const response = await index({ domain: at }).expect(HttpStatus.OK);

        expect(response.body).toEqual(
          expect.objectContaining({ page: 1, offset: 10, itemCount: 10 }),
        );
      }));

    it.each([{ page: 0 }, { offset: 0 }, { offset: 101 }, { page: 'two' }])(
      'refuses %o',
      async (query) => {
        await index({ domain: domain(), ...query }).expect(
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      },
    );
  });

  describe('query helpers', () => {
    /** u1: two tokens (one expiring), u2: one token, u3: none; one revoked client */
    const seed = async (em: EntityManager) => {
      const client = em.create(ClientEntity, {
        name: 'probe',
        grant_type: GrantTypes.PKCE,
      });
      const revoked = em.create(ClientEntity, {
        name: 'revoked',
        grant_type: GrantTypes.PKCE,
        is_revoked: true,
      });
      const [u1, u2, u3] = [1, 2, 3].map(() =>
        em.create(UserEntity, { email: faker.internet.email().toLowerCase() }),
      ) as [UserEntity, UserEntity, UserEntity];
      const token = (user: UserEntity, expiresAt: Date | null) =>
        em.create(AccessTokenEntity, {
          id: faker.string.alphanumeric(40),
          client,
          user,
          expires_at: expiresAt,
          family_id: randomUUID(),
        });
      token(u1, null);
      token(u1, new Date(Date.now() + 60_000));
      token(u2, null);
      await em.flush();
      em.clear();
      return {
        u1: u1.id,
        u2: u2.id,
        u3: u3.id,
        clients: [client.id, revoked.id],
        revoked: revoked.id,
      };
    };
    const ids = (users: UserEntity[]) => users.map((user) => user.id);

    it('filters on a relation with $some and $none', () =>
      managedTransaction(app, async (em) => {
        const { u1, u2, u3 } = await seed(em);
        const among = { id: { $in: [u1, u2, u3] } };

        expect(
          ids(
            await em.find(
              UserEntity,
              { ...among, accessTokens: { $some: { expires_at: null } } },
              { orderBy: { id: 'asc' } },
            ),
          ),
        ).toEqual([u1, u2]);
        expect(
          ids(
            await em.find(UserEntity, {
              ...among,
              accessTokens: { $none: {} },
            }),
          ),
        ).toEqual([u3]);
      }));

    it('filters with a correlated whereExists', () =>
      managedTransaction(app, async (em) => {
        const { u1, u2, u3 } = await seed(em);

        const expiring = await em.find(UserEntity, {
          id: { $in: [u1, u2, u3] },
          ...whereExists(
            (user) =>
              `oauth_access_tokens t where t.user_id = ${user}.id and t.expires_at > ?`,
            [new Date()],
          ),
        });

        expect(ids(expiring)).toEqual([u1]);
      }));

    it('selects, filters and orders on a lazy formula only when asked', () =>
      managedTransaction(app, async (em) => {
        const { u1, u2, u3 } = await seed(em);
        const among = { id: { $in: [u1, u2, u3] } };

        const ordered = await em.find(UserEntity, among, {
          populate: ['access_token_count'],
          orderBy: { access_token_count: 'desc' },
        });
        expect(
          ordered.map((user) => [user.id, user.access_token_count]),
        ).toEqual([
          [u1, 2],
          [u2, 1],
          [u3, 0],
        ]);
        expect(
          ids(
            await em.find(UserEntity, {
              ...among,
              access_token_count: { $gte: 2 },
            }),
          ),
        ).toEqual([u1]);

        em.clear();
        expect(
          (await em.findOneOrFail(UserEntity, u2)).access_token_count,
        ).toBeUndefined();
      }));

    it('applies a named filter only when enabled', () =>
      managedTransaction(app, async (em) => {
        const { clients, revoked } = await seed(em);
        const where = { id: { $in: clients } };

        expect(await em.count(ClientEntity, where)).toEqual(2);
        const active = await em.find(ClientEntity, where, {
          filters: { active: true },
        });
        expect(active.map((client) => client.id)).not.toContain(revoked);
        expect(active).toHaveLength(1);
      }));
  });
});
