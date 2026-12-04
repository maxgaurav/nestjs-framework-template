import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** Who signed in on the authorization page and what they authorize (set by AuthorizationGuard) */
export const AuthorizationSignIn = createParamDecorator(
  (_data, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<Request>().authorizationSignIn,
);
