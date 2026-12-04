import { Injectable, NestMiddleware } from '@nestjs/common';
import { MikroORM, RequestContext } from '@mikro-orm/core';
import type { NextFunction, Request, Response } from 'express';

/**
 * Runs each request in its own EntityManager fork, unless a context already exists
 * (an e2e test puts its requests inside the test's transaction context).
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly orm: MikroORM) {}

  use(_req: Request, _res: Response, next: NextFunction): void {
    if (RequestContext.currentRequestContext()) {
      next();
      return;
    }
    RequestContext.create(this.orm.em, next);
  }
}
