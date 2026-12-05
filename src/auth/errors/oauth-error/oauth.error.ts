import { HttpException, HttpStatus } from '@nestjs/common';

/** RFC 6749 §5.2 error codes of the token endpoint */
export type OAuthErrorCode =
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_grant'
  | 'unauthorized_client'
  | 'unsupported_grant_type';

/**
 * A token endpoint error answered as RFC 6749 §5.2 `{ error, error_description }`: 400, or 401
 * for `invalid_client` (with `WWW-Authenticate: Basic` when the client tried HTTP Basic).
 */
export class OAuthError extends HttpException {
  constructor(
    public readonly error: OAuthErrorCode,
    public readonly description: string,
    /** The client authenticated (or tried to) with HTTP Basic */
    public readonly basicAuthentication = false,
  ) {
    super(
      { error, error_description: description },
      error === 'invalid_client'
        ? HttpStatus.UNAUTHORIZED
        : HttpStatus.BAD_REQUEST,
    );
  }
}
