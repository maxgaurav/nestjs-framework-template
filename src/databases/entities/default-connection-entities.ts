import type { EntityClass } from '@mikro-orm/core';
import { UserEntity } from './user.entity.js';
import { ClientEntity } from './oauth/client.entity.js';
import { AccessTokenEntity } from './oauth/access-token.entity.js';
import { RefreshTokenEntity } from './oauth/refresh-token.entity.js';
import { AuthorizationChallengeEntity } from './oauth/authorization-challenge.entity.js';
import { UserTotpSecretEntity } from './account/user-totp-secret.entity.js';
import { UserRecoveryCodeEntity } from './account/user-recovery-code.entity.js';
import { UserMfaFailureEntity } from './account/user-mfa-failure.entity.js';
import { UserPasskeyEntity } from './account/user-passkey.entity.js';
import { PasskeyChallengeEntity } from './account/passkey-challenge.entity.js';
import { MagicLinkEntity } from './account/magic-link.entity.js';

/**
 * Every entity of the default connection. Registration is explicit: discovery by folder glob
 * would load files with require(), which cannot load ES modules.
 */
export const DefaultConnectionEntities: EntityClass<object>[] = [
  UserEntity,
  ClientEntity,
  AccessTokenEntity,
  RefreshTokenEntity,
  AuthorizationChallengeEntity,
  UserTotpSecretEntity,
  UserRecoveryCodeEntity,
  UserMfaFailureEntity,
  UserPasskeyEntity,
  PasskeyChallengeEntity,
  MagicLinkEntity,
];
