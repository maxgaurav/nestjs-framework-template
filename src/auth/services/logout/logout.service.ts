import { Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import { TokenCookiesService } from '../token-cookies/token-cookies.service.js';
import type { AccessTokenEntity } from '../../../databases/entities/oauth/access-token.entity.js';
import type { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';

/**
 * Signs out: revokes the token family the request authenticated with (this app's session), or
 * every token of the user (`everywhere`). A cookie client's cookies are cleared. The revocation
 * is a native write and holds at once.
 */
@Injectable()
export class LogoutService {
  constructor(
    private readonly accessTokenRepo: AccessTokenRepository,
    private readonly tokenCookies: TokenCookiesService,
  ) {}

  public async logout(
    accessToken: AccessTokenEntity,
    cookieClient: ClientEntity | null,
    everywhere: boolean,
    response: Response,
  ): Promise<void> {
    const userId = accessToken.user?.id;
    if (everywhere && userId !== undefined) {
      await this.accessTokenRepo.revokeAllForUser(userId);
    } else {
      await this.accessTokenRepo.revokeFamily(accessToken.family_id);
    }
    if (cookieClient) {
      this.tokenCookies.clear(response, cookieClient);
    }
  }
}
