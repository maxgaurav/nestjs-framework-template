import { Module, Global } from '@nestjs/common';
import { UserRepository } from './user/user.repository.js';
import { ClientRepository } from './client/client.repository.js';
import { AuthorizationChallengeRepository } from './authorization-challenge/authorization-challenge.repository.js';
import { AccessTokenRepository } from './access-token/access-token.repository.js';
import { RefreshTokenRepository } from './refresh-token/refresh-token.repository.js';

const repositories = [
  UserRepository,
  ClientRepository,
  AuthorizationChallengeRepository,
  AccessTokenRepository,
  RefreshTokenRepository,
];

@Global()
@Module({
  providers: repositories,
  exports: repositories,
})
export class RepositoriesModule {}
