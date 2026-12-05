import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { from, Observable, of, switchMap } from 'rxjs';
import { Request } from 'express';
import { AuthService } from '../../services/auth/auth.service.js';
import { map } from 'rxjs/operators';
import type { AuthorizationOutcome } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

/** Signs the user in to the web session once a sign-in step issued a code (not before MFA) */
@Injectable()
export class MapUserToSessionInterceptor implements NestInterceptor {
  constructor(protected auth: AuthService) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next
      .handle()
      .pipe(
        switchMap((outcome: AuthorizationOutcome) =>
          outcome.kind === 'code'
            ? from(
                this.auth.mapSessionWithUser(
                  context.switchToHttp().getRequest<Request>(),
                  outcome.user,
                  { secondFactor: outcome.secondFactor },
                ),
              ).pipe(map(() => outcome))
            : of(outcome),
        ),
      );
  }
}
