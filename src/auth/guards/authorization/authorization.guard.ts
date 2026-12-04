import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CredentialsGuard } from '../credentials/credentials.guard.js';
import { AuthorizationLoginService } from '../../services/authorization-login/authorization-login.service.js';

type SignIn = Awaited<ReturnType<AuthorizationLoginService['validate']>>;

/** The authorization page's password step: the user and the request become `request.authorizationSignIn` */
@Injectable()
export class AuthorizationGuard extends CredentialsGuard<SignIn> {
  constructor(private readonly login: AuthorizationLoginService) {
    super();
  }

  protected override resolve(request: Request): Promise<SignIn> {
    return this.login.validate(request);
  }

  protected override store(request: Request, result: SignIn): void {
    request.authorizationSignIn = result;
  }
}
