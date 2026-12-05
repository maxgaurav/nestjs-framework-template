import type { UserEntity } from './databases/entities/user.entity.js';
import type { AccessTokenEntity } from './databases/entities/oauth/access-token.entity.js';
import type { ClientEntity } from './databases/entities/oauth/client.entity.js';
import type { PasswordDto } from './auth/dtos/password.dto.js';
import type { GrantTypeResult } from './auth/grant-types/grant-type-implementation.js';
import type { AuthorizationDto } from './auth/dtos/authorization.dto.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserEntity | null;
      /** Set by AccessTokenGuard: the access token the request authenticated with */
      accessToken?: AccessTokenEntity;
      /** Set by AccessTokenGuard when the request authenticated with a cookie client's cookie */
      cookieClient?: ClientEntity;
      /** Set by LoginAccessTokenGuard on `POST /oauth/token` (`@TokenGrant()`) */
      tokenGrant?: GrantTypeResult;
      /** Set by AuthorizationGuard on the password step (`@AuthorizationSignIn()`) */
      authorizationSignIn?: {
        user: UserEntity;
        authorization: AuthorizationDto;
      };
    }
  }
}

/**
 * Everything the app stores in the session. Augmenting `express-session` (not a global
 * namespace) is what types `req.session.<key>` without casts.
 */
declare module 'express-session' {
  interface SessionData {
    /** Last web GET URL, used to redirect back after a failed form post */
    _previous?: { url: string | null };
    /** Pending email/password login step of the authorization flow */
    passwordContent?: PasswordDto & { passwordId: string };
    /**
     * The validated authorization request, from the moment the authorization page is shown until
     * a code is issued for it
     */
    authorizationRequest?: { request: AuthorizationDto; createdAt: number };
    /**
     * A user who passed the first factor on the authorization page and owes the second before a
     * code is issued (`AuthorizationSignInService`)
     */
    authorizationMfa?: {
      userId: number;
      authorization: AuthorizationDto;
      createdAt: number;
      /** `otpauth://` URI of an authenticator being set up on the page */
      setupUri?: string;
      /** Set up and confirmed on the page; the recovery codes were shown */
      verified?: boolean;
    };
    /**
     * A sign-in link this browser asked for (`AuthorizationMagicLinkService`). The link works only
     * with this id; for an email without an account it names no row, and the page looks the same.
     */
    authorizationMagicLink?: {
      linkId: string;
      email: string;
      createdAt: number;
    };
    /** Signed in to the authorization server (`AuthService.mapSessionWithUser`) */
    auth?: {
      isAuth: boolean;
      userId: number | null;
      /** The sign-in passed a second factor (MFA or a user-verified passkey) */
      secondFactor?: boolean;
    };
  }
}
