import { GrantTypes } from '../../grant-types/grant-type-implementation.js';
import { redirectUriProblem } from '../redirect-uri-problem/redirect-uri-problem.js';

/** RFC 6749 §3.3 scope-token: printable ASCII except space, `"` and `\` */
const SCOPE_TOKEN = /^[\x21\x23-\x5B\x5D-\x7E]+$/;

/** Grants that send codes to a redirect URI, so a client using them needs at least one */
const REDIRECTING_GRANTS = new Set<GrantTypes>([
  GrantTypes.AuthorizationCode,
  GrantTypes.PKCE,
]);

export interface ClientRegistrationInput {
  grantType?: GrantTypes;
  isPublic?: boolean;
  redirectUris?: string[];
  scopes?: string[];
}

/**
 * Everything wrong with a client registration (empty when it is valid):
 * - every redirect URI passes `redirectUriProblem`;
 * - only `pkce` clients can be public (no secret): every other grant authenticates with one;
 * - every scope is an RFC 6749 scope token.
 *
 * A redirecting client without redirect URIs is allowed (they can be added later), but it cannot
 * start the authorization flow until one is registered.
 */
export const clientRegistrationProblems = ({
  grantType,
  isPublic = false,
  redirectUris = [],
  scopes = [],
}: ClientRegistrationInput): string[] => [
  ...redirectUris
    .map((uri) => redirectUriProblem(uri))
    .filter((problem): problem is string => problem !== null),
  ...(isPublic && grantType !== undefined && grantType !== GrantTypes.PKCE
    ? [`Only ${GrantTypes.PKCE} clients can be public (got ${grantType})`]
    : []),
  ...scopes
    .filter((scope) => !SCOPE_TOKEN.test(scope))
    .map((scope) => `"${scope}" is not a valid scope`),
];

/** Whether clients with this grant type receive codes on a redirect URI */
export const usesRedirectUris = (grantType: GrantTypes): boolean =>
  REDIRECTING_GRANTS.has(grantType);
