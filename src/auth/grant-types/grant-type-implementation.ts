import { ClientEntity } from '../../databases/entities/oauth/client.entity.js';
import { UserEntity } from '../../databases/entities/user.entity.js';
import type { RefreshTokenEntity } from '../../databases/entities/oauth/refresh-token.entity.js';

export interface GrantTypeResult {
  client: ClientEntity;
  user: UserEntity;
  /** Set by the refresh_token grant: the token to rotate instead of issuing a fresh pair */
  refreshToken?: RefreshTokenEntity;
}

export interface GrantTypeImplementation<T = any> {
  validate(payload: T): Promise<GrantTypeResult>;
}

export interface GrantTypeImplementationInstance {
  new (...args: any[]): GrantTypeImplementation;
}

export enum GrantTypes {
  /**
   * @deprecated Kept only for apps migrating from older codebases; will be removed. It bypasses
   * the authorization page (SSO, passkeys, MFA). New clients use `pkce` or `authorization-code`.
   */
  ImplicitPassword = 'password',
  PKCE = 'pkce',
  AuthorizationCode = 'authorization-code',
  /** RFC 6749 §6: exchange a refresh token for a new token pair */
  RefreshToken = 'refresh_token',
}
