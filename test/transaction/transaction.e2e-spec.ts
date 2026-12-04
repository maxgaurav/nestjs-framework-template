import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { MikroORM } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { faker } from '@faker-js/faker';
import request from 'supertest';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { userFactory } from '../factories/user.factory.js';
import { clientFactory } from '../factories/client.factory.js';
import { AccessTokenEntity } from '../../src/databases/entities/oauth/access-token.entity.js';
import { UserEntity } from '../../src/databases/entities/user.entity.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';
import {
  TransactionProbeModule,
  TransactionProbeState,
} from './transaction-probe.module.js';

describe('E2E transaction setup', () => {
  let app: NestExpressApplication;
  let state: TransactionProbeState;
  /** Outside any test transaction: sees only committed rows */
  const committedUser = (email: string) =>
    app.get(MikroORM).em.fork().findOne(UserEntity, { email });
  const email = () => faker.internet.email().toLowerCase();

  beforeAll(async () => {
    [app] = await basicE2eSetup({ rootModule: TransactionProbeModule });
    state = app.get(TransactionProbeState);
  });

  beforeEach(() => {
    state.committedEmails = [];
    state.createdUsers = [];
  });
  const createdEvents = () => state.createdUsers.map((event) => event.email);

  afterAll(async () => {
    await app.close();
  });

  it('lets guards and validators see data created in the test transaction', async () => {
    const password = 'Secret-password-1';

    const userEmail = await managedTransaction(app, async (em) => {
      // Created without passing a transaction: joins the test transaction
      const client = await clientFactory(app, GrantTypes.ImplicitPassword);
      const user = await userFactory(app, { password });

      const response = await request(app.getHttpServer())
        .post('/oauth/token')
        .set('Accept', 'application/json')
        .send({
          grant_type: GrantTypes.ImplicitPassword,
          client_id: client.id,
          client_secret: client.plainSecret,
          email: user.email,
          password,
        })
        .expect(HttpStatus.CREATED);

      expect(response.body).toEqual(
        expect.objectContaining({
          type: 'Bearer',
          access_token: expect.any(String),
          refresh_token: expect.any(String),
        }),
      );

      // Written by the request's savepoint, visible to the test transaction
      expect(await em.count(AccessTokenEntity, { user: user.id })).toEqual(1);

      return user.email;
    });

    // Everything was rolled back with the test transaction
    expect(await committedUser(userEmail)).toBeNull();
  });

  it('commits the request scope into the test transaction and runs after-commit callbacks', async () => {
    const created = email();

    await managedTransaction(app, async (em) => {
      await request(app.getHttpServer())
        .post('/transaction-probe/users')
        .send({ email: created })
        .expect(HttpStatus.CREATED);

      em.clear();
      expect(await em.findOne(UserEntity, { email: created })).not.toBeNull();
      expect(state.committedEmails).toEqual([created]);
      expect(createdEvents()).toEqual([created]);
    });

    expect(await committedUser(created)).toBeNull();
  });

  it('rolls back only the failed request, keeping earlier test data', async () => {
    const existing = email();
    const failed = email();

    await managedTransaction(app, async (em) => {
      em.create(UserEntity, { email: existing });
      await em.flush();

      await request(app.getHttpServer())
        .post('/transaction-probe/users')
        .send({ email: failed, fail: true })
        .expect(HttpStatus.BAD_REQUEST);

      em.clear();
      expect(await em.findOne(UserEntity, { email: failed })).toBeNull();
      expect(await em.findOne(UserEntity, { email: existing })).not.toBeNull();
      expect(state.committedEmails).toEqual([]);
      // The test's own user was flushed outside any request scope; the request emitted nothing
      expect(createdEvents()).not.toContain(failed);
    });
  });

  it('releases a nested scope inside a request; the request callbacks wait for the request to commit', async () => {
    const outer = email();
    const nested = email();

    await managedTransaction(app, async (em) => {
      const response = await request(app.getHttpServer())
        .post('/transaction-probe/users')
        .send({ email: outer, nestedEmail: nested })
        .expect(HttpStatus.CREATED);

      // When the handler returned, only the nested scope had committed
      expect(response.body.committedBeforeResponse).toEqual([nested]);
      expect(state.committedEmails).toEqual([nested, outer]);
      expect(createdEvents()).toEqual([nested, outer]);

      em.clear();
      expect(await em.findOne(UserEntity, { email: outer })).not.toBeNull();
      expect(await em.findOne(UserEntity, { email: nested })).not.toBeNull();
    });
  });

  // Regression (spike S3): a nested scope used to flush the outer scope's pending changes inside
  // its savepoint, and its rollback silently lost them
  it('keeps the unflushed outer changes when a nested scope fails, dropping its row and callback', async () => {
    const outer = email();
    const nested = email();

    await managedTransaction(app, async (em) => {
      await request(app.getHttpServer())
        .post('/transaction-probe/users')
        .send({ email: outer, nestedEmail: nested, nestedFail: true })
        .expect(HttpStatus.CREATED);

      em.clear();
      expect(await em.findOne(UserEntity, { email: outer })).not.toBeNull();
      expect(await em.findOne(UserEntity, { email: nested })).toBeNull();
      expect(state.committedEmails).toEqual([outer]);
      expect(createdEvents()).toEqual([outer]);
    });
  });

  it('really commits outside a test transaction, then runs the callbacks', async () => {
    const created = email();
    try {
      await request(app.getHttpServer())
        .post('/transaction-probe/users')
        .send({ email: created })
        .expect(HttpStatus.CREATED);

      expect(await committedUser(created)).not.toBeNull();
      expect(state.committedEmails).toEqual([created]);
      // The listener ran after the commit: the row was visible outside the transaction
      expect(state.createdUsers).toEqual([{ email: created, committed: true }]);
    } finally {
      await app
        .get(MikroORM)
        .em.fork()
        .nativeDelete(UserEntity, { email: created });
    }
  });

  it('refuses database access outside any request or transaction context', async () => {
    await expect(app.get(EntityManager).find(UserEntity, {})).rejects.toThrow(
      /global EntityManager/,
    );
  });
});
