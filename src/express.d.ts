import type { UserModel } from './databases/models/user.model.js';
import type { Transaction } from 'sequelize';
import type { PasswordDto } from './auth/dtos/password.dto.js';
import type { GrantTypeResult } from './auth/grant-types/grant-type-implementation.js';
import type { AuthorizationDto } from './auth/dtos/authorization.dto.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserModel | null;
      /** Set by LoginAccessTokenGuard on `POST /oauth/token` (`@TokenGrant()`) */
      tokenGrant?: GrantTypeResult;
      /** Set by AuthorizationGuard on the password step (`@AuthorizationSignIn()`) */
      authorizationSignIn?: {
        user: UserModel;
        authorization: AuthorizationDto;
      };
      scopeTransaction?: Transaction;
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
  }
}
