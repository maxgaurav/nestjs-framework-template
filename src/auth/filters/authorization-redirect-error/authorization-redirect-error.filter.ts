import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthorizationRedirectError } from '../../errors/authorization-redirect-error/authorization-redirect.error.js';

/** Sends a refused authorization request back to the client (RFC 6749 §4.1.2.1) */
@Catch(AuthorizationRedirectError)
export class AuthorizationRedirectErrorFilter implements ExceptionFilter {
  catch(exception: AuthorizationRedirectError, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .redirect(HttpStatus.FOUND, exception.location());
  }
}
