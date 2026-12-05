import { ClientEntity } from '../../databases/entities/oauth/client.entity.js';
import { UserEntity } from '../../databases/entities/user.entity.js';
import type { RefreshTokenEntity } from '../../databases/entities/oauth/refresh-token.entity.js';
import type { AccessTokenDto } from '../dtos/access-token.dto.js';

export interface GrantTypeResult {
  client: ClientEntity;
  user: UserEntity;
  /** Set by the refresh_token grant: the token to rotate instead of issuing a fresh pair */
  refreshToken?: RefreshTokenEntity;
}

/**
 * A token request grant. `client` is the client the request authenticated as
 * (`TokenRequestService`), or `null` for the deprecated `password` grant, which authenticates
 * its client itself.
 */
export interface GrantTypeImplementation {
  validate(
    payload: AccessTokenDto,
    client: ClientEntity | null,
  ): Promise<GrantTypeResult>;
}

export interface GrantTypeImplementationInstance {
  new (...args: any[]): GrantTypeImplementation;
}

/** How a client is registered: the flow it signs users in with */
export enum GrantTypes {
  /**
   * @deprecated Kept (not removed) only for apps migrating from older codebases. It bypasses
   * the authorization page (SSO, passkeys, MFA). New clients use `pkce` or `authorization-code`.
   */
  ImplicitPassword = 'password',
  /** Authorization code with PKCE; the client may be public (no secret) */
  PKCE = 'pkce',
  /** Authorization code for a confidential client (it authenticates with its secret) */
  AuthorizationCode = 'authorization-code',
}

/** `grant_type` of a token request (RFC 6749) */
export enum TokenGrantTypes {
  /** RFC 6749 §4.1.3, with `code_verifier` when the code was issued with a PKCE challenge */
  AuthorizationCode = 'authorization_code',
  /** RFC 6749 §6: exchange a refresh token for a new token pair */
  RefreshToken = 'refresh_token',
  /** @deprecated RFC 6749 §4.3; see `GrantTypes.ImplicitPassword` */
  Password = 'password',
}
