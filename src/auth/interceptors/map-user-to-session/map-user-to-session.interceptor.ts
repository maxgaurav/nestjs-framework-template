import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { from, Observable, switchMap } from 'rxjs';
import { AuthorizationChallengeEntity } from '../../../databases/entities/oauth/authorization-challenge.entity.js';
import { Request } from 'express';
import { AuthService } from '../../services/auth/auth.service.js';
import { map } from 'rxjs/operators';

@Injectable()
export class MapUserToSessionInterceptor implements NestInterceptor {
  constructor(protected auth: AuthService) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      switchMap((result: AuthorizationChallengeEntity) =>
        from(result.user.loadOrFail())
          .pipe(
            switchMap((user) =>
              this.auth.mapSessionWithUser(
                context.switchToHttp().getRequest<Request>().session,
                user,
              ),
            ),
          )
          .pipe(map(() => result)),
      ),
    );
  }
}
