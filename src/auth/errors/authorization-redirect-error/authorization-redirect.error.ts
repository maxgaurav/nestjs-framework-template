/** RFC 6749 §4.1.2.1 error codes sent back to the client's redirect URI */
export type AuthorizationErrorCode =
  | 'invalid_request'
  | 'unauthorized_client'
  | 'access_denied'
  | 'unsupported_response_type';

/**
 * A refused authorization request whose client and redirect URI are valid: the browser goes back
 * to the redirect URI with `error`, `error_description` and the request's `state`
 * (`AuthorizationRedirectErrorFilter`).
 */
export class AuthorizationRedirectError extends Error {
  constructor(
    public readonly redirectUri: string,
    public readonly error: AuthorizationErrorCode,
    public readonly description: string,
    public readonly state: string | null,
  ) {
    super(description);
  }

  /** The redirect URI with the error parameters */
  public location(): string {
    const url = new URL(this.redirectUri);
    url.searchParams.set('error', this.error);
    url.searchParams.set('error_description', this.description);
    if (this.state !== null) {
      url.searchParams.set('state', this.state);
    }
    return url.toString();
  }
}
