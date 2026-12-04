import { HttpStatus } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { basicE2eSetup } from '../basic-e2e-setup.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';

/**
 * Sign-in rate limits. Every request in a test comes from the same IP, so the per-IP limits get
 * their own app; the other app keeps them out of the way to test the per-client and per-email ones.
 * Counts live in the app's in-memory storage and are not rolled back with transactions: these
 * tests never write to the database (unknown clients, no sign-in).
 */
describe('Sign-in rate limits (e2e)', () => {
  const keys = [
    'RATE_LIMIT_TOKEN_PER_IP',
    'RATE_LIMIT_TOKEN_PER_CLIENT',
    'RATE_LIMIT_LOGIN_PER_IP',
    'RATE_LIMIT_LOGIN_PER_EMAIL',
  ] as const;
  const previous = Object.fromEntries(
    keys.map((key) => [key, process.env[key]]),
  );

  const appWith = async (limits: Record<(typeof keys)[number], string>) => {
    Object.assign(process.env, limits);
    const [app] = await basicE2eSetup();
    return app;
  };

  let perIdentity: NestExpressApplication;
  let perIp: NestExpressApplication;

  beforeAll(async () => {
    perIdentity = await appWith({
      RATE_LIMIT_TOKEN_PER_IP: '1000/60',
      RATE_LIMIT_TOKEN_PER_CLIENT: '3/60',
      RATE_LIMIT_LOGIN_PER_IP: '1000/60',
      RATE_LIMIT_LOGIN_PER_EMAIL: '3/60',
    });
    perIp = await appWith({
      RATE_LIMIT_TOKEN_PER_IP: '3/60',
      RATE_LIMIT_TOKEN_PER_CLIENT: '1000/60',
      RATE_LIMIT_LOGIN_PER_IP: '3/60',
      RATE_LIMIT_LOGIN_PER_EMAIL: '1000/60',
    });
  });

  afterAll(async () => {
    for (const key of keys) {
      if (previous[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[key];
      }
    }
    await perIdentity.close();
    await perIp.close();
  });

  const token = (app: NestExpressApplication, clientId: string) =>
    request(app.getHttpServer())
      .post('/oauth/token')
      .set('Accept', 'application/json')
      .send({
        grant_type: GrantTypes.AuthorizationCode,
        code: 'unknown',
        client_id: clientId,
        client_secret: 'wrong',
      });

  const emailStep = (app: NestExpressApplication, email: string) =>
    request(app.getHttpServer())
      .post('/oauth/authorization/password')
      .type('form')
      .set('Accept', 'text/html')
      .send({ token: 'invalid', email });

  /** Statuses of `count` calls made one after another */
  const statuses = async (
    count: number,
    call: (attempt: number) => request.Test,
  ) => {
    const result: number[] = [];
    for (let attempt = 0; attempt < count; attempt++) {
      result.push((await call(attempt)).status);
    }
    return result;
  };

  it('limits token requests per client_id, and only for that client', async () => {
    const client = crypto.randomUUID();
    const result = await statuses(4, () => token(perIdentity, client));

    expect(result.slice(0, 3)).not.toContain(HttpStatus.TOO_MANY_REQUESTS);
    expect(result[3]).toEqual(HttpStatus.TOO_MANY_REQUESTS);
    expect((await token(perIdentity, crypto.randomUUID())).status).not.toEqual(
      HttpStatus.TOO_MANY_REQUESTS,
    );
  });

  it('limits sign-in attempts per email, ignoring case', async () => {
    const email = `${crypto.randomUUID()}@example.com`;
    const result = await statuses(4, (attempt) =>
      emailStep(perIdentity, attempt === 3 ? email.toUpperCase() : email),
    );

    expect(result.slice(0, 3)).not.toContain(HttpStatus.TOO_MANY_REQUESTS);
    expect(result[3]).toEqual(HttpStatus.TOO_MANY_REQUESTS);
    expect(
      (await emailStep(perIdentity, `${crypto.randomUUID()}@example.com`))
        .status,
    ).not.toEqual(HttpStatus.TOO_MANY_REQUESTS);
  });

  it('limits token requests per IP across clients', async () => {
    const result = await statuses(4, () => token(perIp, crypto.randomUUID()));

    expect(result.slice(0, 3)).not.toContain(HttpStatus.TOO_MANY_REQUESTS);
    expect(result[3]).toEqual(HttpStatus.TOO_MANY_REQUESTS);
  });

  it('limits sign-in attempts per IP across emails, separately from tokens', async () => {
    const result = await statuses(4, () =>
      emailStep(perIp, `${crypto.randomUUID()}@example.com`),
    );

    expect(result.slice(0, 3)).not.toContain(HttpStatus.TOO_MANY_REQUESTS);
    expect(result[3]).toEqual(HttpStatus.TOO_MANY_REQUESTS);
  });
});
