import { Module, Global } from '@nestjs/common';
import { UserRepository } from './user/user.repository.js';
import { ClientRepository } from './client/client.repository.js';
import { AuthorizationChallengeRepository } from './authorization-challenge/authorization-challenge.repository.js';

@Global()
@Module({
  providers: [
    UserRepository,
    ClientRepository,
    AuthorizationChallengeRepository,
  ],
  exports: [UserRepository, ClientRepository, AuthorizationChallengeRepository],
})
export class RepositoriesModule {}
