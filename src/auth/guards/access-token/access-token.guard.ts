import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { IncomingHttpHeaders } from 'http2';
import jwt from 'jsonwebtoken';
import { AuthService } from '../../services/auth/auth.service.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { TokenCookiesService } from '../../services/token-cookies/token-cookies.service.js';
import type { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * API authentication with an access token:
 * - an `Authorization: Bearer` header (native apps, servers) wins;
 * - otherwise a cookie client's `__Host-at-<slug>` cookie, the client found by the request's
 *   `Origin` (never `Referer`). The token must belong to that client, and a state-changing
 *   request must be `Content-Type: application/json` (a CORS preflight a cross-site form cannot
 *   skip).
 *
 * 401s carry RFC 6750 `WWW-Authenticate`.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly clientRepo: ClientRepository,
    private readonly tokenCookies: TokenCookiesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const unauthorized = (error: boolean) => {
      response.setHeader(
        'WWW-Authenticate',
        error ? 'Bearer error="invalid_token"' : 'Bearer',
      );
      return new UnauthorizedException();
    };

    let token = this.getBearerToken(request.headers);
    let cookieClient: ClientEntity | null = null;
    if (token === null) {
      cookieClient = await this.cookieClientOf(request);
      token = cookieClient
        ? this.tokenCookies.accessToken(request, cookieClient)
        : null;
      if (token === null) {
        // RFC 6750 §3.1: no credentials, so no error code
        throw unauthorized(false);
      }
      if (!this.sendsJson(request)) {
        throw new ForbiddenException(
          'Cookie-authenticated changes must be sent as application/json',
        );
      }
    }

    let accessToken;
    try {
      accessToken = await this.authService.findActiveAccessToken(token);
    } catch (error) {
      throw error instanceof jwt.JsonWebTokenError ? unauthorized(true) : error;
    }
    const user = accessToken?.user?.$;
    if (
      !accessToken ||
      !user ||
      (cookieClient !== null && accessToken.client.id !== cookieClient.id)
    ) {
      throw unauthorized(true);
    }
    request.user = user;
    request.accessToken = accessToken;
    if (cookieClient) {
      request.cookieClient = cookieClient;
    }
    return true;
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

  private cookieClientOf(request: Request): Promise<ClientEntity | null> {
    const origin = request.headers.origin;
    return origin
      ? this.clientRepo.findCookieClientForOrigin(origin)
      : Promise.resolve(null);
  }

  private sendsJson(request: Request): boolean {
    return (
      SAFE_METHODS.has(request.method.toUpperCase()) ||
      (request.headers['content-type'] ?? '')
        .toLowerCase()
        .startsWith('application/json')
    );
  }
}
