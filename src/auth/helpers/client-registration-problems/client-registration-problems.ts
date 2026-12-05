import { GrantTypes } from '../../grant-types/grant-type-implementation.js';
import { redirectUriProblem } from '../redirect-uri-problem/redirect-uri-problem.js';
import {
  COOKIE_SLUG,
  isRegistrableOrigin,
  TokenDelivery,
} from '../token-delivery/token-delivery.js';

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
  allowedOrigins?: string[];
}

/** A client's token delivery settings, as they stand after a registration or an update */
export interface TokenDeliveryState {
  grantType: GrantTypes;
  isPublic: boolean;
  tokenDelivery: TokenDelivery;
  cookieSlug: string | null;
  allowedOrigins: string[];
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
  allowedOrigins = [],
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
  ...allowedOrigins
    .filter((origin) => !isRegistrableOrigin(origin))
    .map(
      (origin) =>
        `"${origin}" is not an origin (https://host[:port], or http://localhost:port; no path)`,
    ),
];

/**
 * What is wrong with a client's token delivery (empty when it is valid). Cookie mode is for
 * public PKCE clients only (SPAs), needs a slug for its cookie names and at least one origin;
 * only cookie clients have allowed origins. Uniqueness across clients is the repository's.
 */
export const tokenDeliveryProblems = ({
  grantType,
  isPublic,
  tokenDelivery,
  cookieSlug,
  allowedOrigins,
}: TokenDeliveryState): string[] => {
  if (tokenDelivery === TokenDelivery.Body) {
    return [
      ...(cookieSlug === null
        ? []
        : ['Only cookie clients have a cookie slug']),
      ...(allowedOrigins.length === 0
        ? []
        : ['Only cookie clients have allowed origins']),
    ];
  }
  return [
    ...(grantType === GrantTypes.PKCE && isPublic
      ? []
      : ['Cookie delivery is for public pkce clients only']),
    ...(cookieSlug !== null && COOKIE_SLUG.test(cookieSlug)
      ? []
      : ['A cookie client needs a cookie slug of 1 to 20 a-z, 0-9 or -']),
    ...(allowedOrigins.length > 0
      ? []
      : ['A cookie client needs at least one allowed origin']),
  ];
};

/** Whether clients with this grant type receive codes on a redirect URI */
export const usesRedirectUris = (grantType: GrantTypes): boolean =>
  REDIRECTING_GRANTS.has(grantType);
