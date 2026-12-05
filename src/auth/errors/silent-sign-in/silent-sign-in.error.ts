import type { AuthorizationOutcome } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

/**
 * Not a failure: the authorization page skips its form (silent login). Thrown so the page's
 * `@Render` handler can end in a redirect instead (`SilentSignInFilter`).
 */
export class SilentSignInError extends Error {
  constructor(public readonly outcome: AuthorizationOutcome) {
    super('Signed in without the login form');
  }
}
