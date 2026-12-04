import type { EntityClass } from '@mikro-orm/core';
import { UserEntity } from './user.entity.js';
import { ClientEntity } from './oauth/client.entity.js';
import { AccessTokenEntity } from './oauth/access-token.entity.js';
import { RefreshTokenEntity } from './oauth/refresh-token.entity.js';
import { AuthorizationChallengeEntity } from './oauth/authorization-challenge.entity.js';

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
];
