import { INestApplication } from '@nestjs/common';
import { faker } from '@faker-js/faker';
import { ClientModel } from '../../src/databases/models/oauth/client.model.js';
import {
  type ClientRegistration,
  ClientRepository,
} from '../../src/repositories/client/client.repository.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';

/** The redirect URI every factory client registers unless told otherwise */
export const TEST_REDIRECT_URI = 'http://localhost:4200/callback';

/** A client plus the plain secret it authenticates with (the database only holds its hash) */
export type TestClient = ClientModel & { plainSecret: string | null };

/**
 * Creates an OAuth client through the app's own repository (random secret, or none when public).
 * Inside `managedTransaction` the insert joins the test transaction through cls-hooked.
 */
export const clientFactory = async (
  app: INestApplication,
  grantType: GrantTypes = GrantTypes.ImplicitPassword,
  registration: ClientRegistration = {},
): Promise<TestClient> => {
  const { client, secret } = await app
    .get(ClientRepository)
    .create(faker.company.name(), grantType, {
      redirectUris: [TEST_REDIRECT_URI],
      ...registration,
    });
  return Object.assign(client, { plainSecret: secret });
};
