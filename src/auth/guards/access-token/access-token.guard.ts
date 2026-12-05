import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { from, Observable, throwError } from 'rxjs';
import type { Request, Response } from 'express';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../services/auth/auth.service.js';
import { IncomingHttpHeaders } from 'http2';
import jwt from 'jsonwebtoken';

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): Observable<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const token = this.getBearerToken(request.headers);
    if (token === null) {
      // RFC 6750 §3.1: no credentials, so no error code
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException();
    }
    const invalidToken = () => {
      response.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
      return new UnauthorizedException();
    };

    return from(this.authService.findUserByToken(token)).pipe(
      map((user) => {
        if (!user) {
          throw invalidToken();
        }
        request.user = user;
        return true;
      }),
      catchError((err: Error) =>
        throwError(() =>
          err instanceof jwt.JsonWebTokenError ? invalidToken() : err,
        ),
      ),
    );
  }

  /**
   * The bearer token of the Authorization header, or null when none was sent
   * @param headers
   */
  public getBearerToken(headers: IncomingHttpHeaders): string | null {
    if (!headers.accept?.toLowerCase().includes('application/json')) {
      throw new NotFoundException();
    }

    const authorization = headers.authorization;
    if (
      typeof authorization !== 'string' ||
      !authorization.toLowerCase().startsWith('bearer ')
    ) {
      return null;
    }

    return authorization.slice(7);
  }
}
