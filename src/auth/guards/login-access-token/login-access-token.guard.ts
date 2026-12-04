import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CredentialsGuard } from '../credentials/credentials.guard.js';
import { TokenRequestService } from '../../services/token-request/token-request.service.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';

/** `POST /oauth/token`: the grant's result (user and client) becomes `request.tokenGrant` */
@Injectable()
export class LoginAccessTokenGuard extends CredentialsGuard<GrantTypeResult> {
  constructor(private readonly tokenRequest: TokenRequestService) {
    super();
  }

  protected override resolve(request: Request): Promise<GrantTypeResult> {
    return this.tokenRequest.validate(request);
  }

  protected override store(request: Request, result: GrantTypeResult): void {
    request.tokenGrant = result;
  }
}
