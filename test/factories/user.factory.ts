import { INestApplication } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { faker } from '@faker-js/faker';
import { UserEntity } from '../../src/databases/entities/user.entity.js';
import { UserRepository } from '../../src/repositories/user/user.repository.js';
import { HashEncryptService } from '../../src/auth/services/hash-encrypt/hash-encrypt.service.js';

/**
 * Creates and flushes a user. Inside `managedTransaction` the insert joins the test transaction.
 *
 * A plain `password` is hashed the same way the app hashes it.
 */
export const userFactory = async (
  app: INestApplication,
  overwrite: Partial<Pick<UserEntity, 'email' | 'password'>> = {},
): Promise<UserEntity> => {
  const password = overwrite.password
    ? await app.get(HashEncryptService).createHash(overwrite.password)
    : null;

  const user = app.get(UserRepository).create({
    email: overwrite.email ?? faker.internet.email().toLowerCase(),
    password,
  });
  await app.get(EntityManager).flush();
  return user;
};
