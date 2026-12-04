import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** What `POST /oauth/token` authenticated (set by LoginAccessTokenGuard) */
export const TokenGrant = createParamDecorator(
  (_data, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<Request>().tokenGrant,
);
