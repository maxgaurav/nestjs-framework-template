import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Response } from 'express';

/**
 * Token responses must never be cached (RFC 6749 §5.1). Set before the handler runs, so error
 * responses written by exception filters carry the headers too.
 */
@Injectable()
export class NoStoreMiddleware implements NestMiddleware {
  use(_req: unknown, res: Response, next: () => void) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  }
}
