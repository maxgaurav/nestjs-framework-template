import { Allow, IsNotEmpty, IsString, IsUUID } from 'class-validator';
import { ClientIdExists } from '../validators/client-id-exists/client-id-exists.validator.js';
import { RedirectUriRegistered } from '../validators/redirect-uri-registered/redirect-uri-registered.validator.js';

/**
 * An authorization request (RFC 6749 §4.1.1 with RFC 7636): `response_type=code`, `client_id`,
 * `redirect_uri`, `state`, `code_challenge`, `code_challenge_method=S256`.
 *
 * Only the client and the redirect URI are validated here: until both are known good, a problem
 * is shown on an error page (never a redirect to an unverified URI). Everything else is checked
 * by `AuthorizationRequestService`, whose refusals go back to the client's redirect URI.
 */
export class AuthorizationDto {
  @IsNotEmpty()
  @IsUUID()
  @ClientIdExists()
  public client_id!: string;

  // Exactly one of the client's registered redirect URIs. Not @IsUrl: native apps register
  // custom schemes (com.example.app:/callback), and the exact match is stricter anyway.
  @IsNotEmpty()
  @IsString()
  @RedirectUriRegistered()
  public redirect_uri!: string;

  @Allow()
  public response_type?: unknown;

  @Allow()
  public code_challenge?: unknown;

  @Allow()
  public code_challenge_method?: unknown;

  /** `login` shows the login form even to a signed-in browser (silent login off for this request) */
  @Allow()
  public prompt?: unknown;

  /** Opaque client value, returned unchanged with the code or the error */
  @Allow()
  public state?: unknown;
}
