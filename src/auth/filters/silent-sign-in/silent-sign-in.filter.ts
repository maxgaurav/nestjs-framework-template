import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Response } from 'express';
import { SilentSignInError } from '../../errors/silent-sign-in/silent-sign-in.error.js';
import { AuthorizationRedirector } from '../../redirections/authorization/authorization.redirector.js';

/** Silent login: back to the client with the code, or on to the MFA step */
@Injectable()
@Catch(SilentSignInError)
export class SilentSignInFilter implements ExceptionFilter {
  constructor(private readonly redirector: AuthorizationRedirector) {}

  catch(exception: SilentSignInError, host: ArgumentsHost) {
    const http = host.switchToHttp();
    http
      .getResponse<Response>()
      .redirect(
        HttpStatus.FOUND,
        this.redirector.generateUrl(http.getRequest(), exception.outcome),
      );
  }
}
