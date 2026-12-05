import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SignInExpiredError } from '../../errors/sign-in-expired/sign-in-expired.error.js';

/** The authorization page's error view for a browser; JSON for `fetch` calls */
@Catch(SignInExpiredError)
export class SignInExpiredFilter implements ExceptionFilter {
  catch(exception: SignInExpiredError, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<Request>();
    const response = host.switchToHttp().getResponse<Response>();
    response.status(exception.getStatus());
    if (request.accepts(['html', 'json']) === 'json') {
      response.json({ message: exception.message });
      return;
    }
    response.render('authorization/invalid-request', {
      errors: [exception.message],
    });
  }
}
