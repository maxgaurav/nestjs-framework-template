import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { SignInExpiredError } from '../../errors/sign-in-expired/sign-in-expired.error.js';
import { MFA_STEP_TTL_MS } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

/** The MFA step of the authorization page: only after a first factor, and only for a while */
@Injectable()
export class PendingMfaGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const session = context.switchToHttp().getRequest<Request>().session;
    const pending = session?.authorizationMfa;
    if (!pending || Date.now() - pending.createdAt > MFA_STEP_TTL_MS) {
      if (session) {
        session.authorizationMfa = undefined;
      }
      throw new SignInExpiredError();
    }
    return true;
  }
}
