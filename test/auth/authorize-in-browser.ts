import { HttpStatus, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { TEST_REDIRECT_URI } from '../factories/client.factory.js';
import type { ClientEntity } from '../../src/databases/entities/oauth/client.entity.js';
import type { UserEntity } from '../../src/databases/entities/user.entity.js';

/**
 * Authorize → sign in on the authorization page (email, then password) → the redirect back to
 * the client, as a browser does it
 */
export const authorizeInBrowser = async (
  app: INestApplication,
  client: ClientEntity,
  user: UserEntity,
  password: string,
  query: Record<string, string> = {},
): Promise<URL> => {
  const { location } = await passwordSignIn(app, client, user, password, query);
  return new URL(location);
};

/**
 * The authorization page up to the password step: where it sends the browser next (the client,
 * or the MFA step), and the browser to go on with
 */
export const passwordSignIn = async (
  app: INestApplication,
  client: ClientEntity,
  user: UserEntity,
  password: string,
  query: Record<string, string> = {},
) => {
  const browser = request.agent(app.getHttpServer());
  const page = await browser
    .get('/oauth/authorization')
    .query({
      response_type: 'code',
      client_id: client.id,
      redirect_uri: TEST_REDIRECT_URI,
      state: 'af0ifjsldkj',
      ...query,
    })
    .set('Accept', 'text/html')
    .expect(HttpStatus.OK);
  const token = /name="token" value="([^"]+)"/.exec(page.text)?.[1];
  const emailStep = await browser
    .post('/oauth/authorization/password')
    .type('form')
    .set('Accept', 'text/html')
    .send({ token, email: user.email })
    .expect(HttpStatus.FOUND);
  const passwordUrl = new URL(
    emailStep.headers['location'] as string,
    'http://x',
  );
  const passwordPage = await browser
    .get(passwordUrl.pathname + passwordUrl.search)
    .set('Accept', 'text/html')
    .expect(HttpStatus.OK);
  const passwordToken = /name="token" value="([^"]+)"/.exec(
    passwordPage.text,
  )?.[1];
  const login = await browser
    .post('/oauth/authorization/login')
    .type('form')
    .set('Accept', 'text/html')
    .send({ token: passwordToken, email: user.email, password })
    .expect(HttpStatus.FOUND);
  return { browser, location: login.headers['location'] as string };
};
