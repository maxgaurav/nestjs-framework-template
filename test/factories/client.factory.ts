import { INestApplication } from '@nestjs/common';
import { Transaction } from 'sequelize';
import { faker } from '@faker-js/faker';
import { ClientModel } from '../../src/databases/models/oauth/client.model.js';
import { ClientRepository } from '../../src/repositories/client/client.repository.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';

/**
 * Creates an OAuth client through the app's own repository (random secret).
 * Inside `managedTransaction` the insert joins the test transaction through cls-hooked.
 */
export const clientFactory = (
  app: INestApplication,
  grantType: GrantTypes = GrantTypes.ImplicitPassword,
  transaction?: Transaction,
): Promise<ClientModel> =>
  app
    .get(ClientRepository)
    .create(faker.company.name(), grantType, transaction);
