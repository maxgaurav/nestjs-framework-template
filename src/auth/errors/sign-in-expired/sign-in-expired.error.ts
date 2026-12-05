import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * A step of the authorization page reached without the steps before it, or after they expired
 * (MFA after the password, a passkey without the login page). Not an UnauthorizedException: the
 * web login redirect would not help, the user starts again from the application.
 */
export class SignInExpiredError extends HttpException {
  constructor(
    message = 'The sign-in expired: start again from the application',
  ) {
    super(message, HttpStatus.UNAUTHORIZED);
  }
}
