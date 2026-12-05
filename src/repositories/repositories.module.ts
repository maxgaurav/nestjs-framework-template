import { Module, Global } from '@nestjs/common';
import { UserRepository } from './user/user.repository.js';
import { ClientRepository } from './client/client.repository.js';
import { AuthorizationChallengeRepository } from './authorization-challenge/authorization-challenge.repository.js';
import { AccessTokenRepository } from './access-token/access-token.repository.js';
import { RefreshTokenRepository } from './refresh-token/refresh-token.repository.js';
import { MfaRepository } from './mfa/mfa.repository.js';
import { PasskeyRepository } from './passkey/passkey.repository.js';
import { MagicLinkRepository } from './magic-link/magic-link.repository.js';

const repositories = [
  UserRepository,
  ClientRepository,
  AuthorizationChallengeRepository,
  AccessTokenRepository,
  RefreshTokenRepository,
  MfaRepository,
  PasskeyRepository,
  MagicLinkRepository,
];

@Global()
@Module({
  providers: repositories,
  exports: repositories,
})
export class RepositoriesModule {}
