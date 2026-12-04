import { INestApplication } from '@nestjs/common';
import { faker } from '@faker-js/faker';
import { EntityManager } from '@mikro-orm/postgresql';
import { ClientEntity } from '../../src/databases/entities/oauth/client.entity.js';
import {
  type ClientRegistration,
  ClientRepository,
} from '../../src/repositories/client/client.repository.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';

/** The redirect URI every factory client registers unless told otherwise */
export const TEST_REDIRECT_URI = 'http://localhost:4200/callback';

/** A client plus the plain secret it authenticates with (the database only holds its hash) */
export type TestClient = ClientEntity & { plainSecret: string | null };

/**
 * Creates and flushes an OAuth client through the app's own repository (random secret, or none
 * when public). Inside `managedTransaction` the insert joins the test transaction.
 */
export const clientFactory = async (
  app: INestApplication,
  grantType: GrantTypes = GrantTypes.ImplicitPassword,
  registration: ClientRegistration = {},
): Promise<TestClient> => {
  const { client, secret } = app
    .get(ClientRepository)
    .createClient(faker.company.name(), grantType, {
      redirectUris: [TEST_REDIRECT_URI],
      ...registration,
    });
  await app.get(EntityManager).flush();
  return Object.assign(client, { plainSecret: secret });
};
