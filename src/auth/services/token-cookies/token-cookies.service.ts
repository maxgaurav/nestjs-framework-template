import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import type { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';
import {
  accessCookieName,
  parseCookies,
  REFRESH_COOKIE_PATH,
  refreshCookieName,
} from '../../helpers/token-delivery/token-delivery.js';

/** A cookie client's signed tokens and when they expire */
export interface CookieTokens {
  accessToken: string;
  accessExpiresAt: Date | null;
  refreshToken: string;
  refreshExpiresAt: Date | null;
}

/**
 * The token cookies of cookie clients (SPAs): `__Host-at-<slug>` (every API request, `Path=/`)
 * and `__Secure-rt-<slug>` (only the token endpoint). Both `HttpOnly; Secure; SameSite=Strict`
 * without `Domain`, so each SPA's cookies stay apart and JavaScript never reads them.
 */
@Injectable()
export class TokenCookiesService {
  public set(response: Response, client: ClientEntity, tokens: CookieTokens) {
    const slug = this.slugOf(client);
    response.cookie(
      accessCookieName(slug),
      tokens.accessToken,
      this.options('/', tokens.accessExpiresAt),
    );
    response.cookie(
      refreshCookieName(slug),
      tokens.refreshToken,
      this.options(REFRESH_COOKIE_PATH, tokens.refreshExpiresAt),
    );
  }

  /** Expires both cookies (`Max-Age=0`) */
  public clear(response: Response, client: ClientEntity) {
    const slug = this.slugOf(client);
    response.cookie(accessCookieName(slug), '', {
      ...this.options('/', null),
      maxAge: 0,
    });
    response.cookie(refreshCookieName(slug), '', {
      ...this.options(REFRESH_COOKIE_PATH, null),
      maxAge: 0,
    });
  }

  public accessToken(request: Request, client: ClientEntity): string | null {
    return this.read(request, accessCookieName(this.slugOf(client)));
  }

  public refreshToken(request: Request, client: ClientEntity): string | null {
    return this.read(request, refreshCookieName(this.slugOf(client)));
  }

  private read(request: Request, name: string): string | null {
    const value = parseCookies(request.headers.cookie).get(name);
    return value ? value : null;
  }

  /** A session cookie when the token never expires */
  private options(path: string, expiresAt: Date | null): CookieOptions {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path,
      ...(expiresAt === null
        ? {}
        : {
            // Whole seconds, rounded like the response's expires_in (Express floors)
            maxAge:
              Math.max(
                0,
                Math.round((expiresAt.getTime() - Date.now()) / 1000),
              ) * 1000,
          }),
    };
  }

  private slugOf(client: ClientEntity): string {
    if (client.cookie_slug === null) {
      throw new Error(`Client ${client.id} has no cookie slug`);
    }
    return client.cookie_slug;
  }
}
