import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { OAuthError } from '../../errors/oauth-error/oauth.error.js';

/** Writes an OAuthError as RFC 6749 §5.2 JSON, with `WWW-Authenticate` when it is due */
@Catch(OAuthError)
export class OAuthErrorFilter implements ExceptionFilter {
  catch(exception: OAuthError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (exception.error === 'invalid_client' && exception.basicAuthentication) {
      response.setHeader('WWW-Authenticate', 'Basic realm="oauth"');
    }
    response.status(exception.getStatus()).json(exception.getResponse());
  }
}
