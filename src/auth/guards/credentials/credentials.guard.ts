import {
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  UnprocessableEntityException,
  ValidationError,
} from '@nestjs/common';
import type { Request } from 'express';

/** The validation error body every refused sign-in answers with */
export const INVALID_CREDENTIALS: ValidationError[] = [
  {
    property: 'credentials',
    constraints: { credentials: 'Credentials are invalid' },
    children: [],
  },
];

/**
 * A sign-in step: `resolve` works out who (or what) the request authenticates and `store` puts
 * the result on the request. Refusals keep one shape for clients:
 * - `UnauthorizedException` from `resolve` → 422 with INVALID_CREDENTIALS;
 * - any other error (422 validation errors, 404 for a wrong Accept header, …) as thrown;
 * - nothing resolved → 401.
 */
export abstract class CredentialsGuard<T> implements CanActivate {
  protected abstract resolve(request: Request): Promise<T | null | undefined>;

  protected abstract store(request: Request, result: T): void;

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    let result: T | null | undefined;
    try {
      result = await this.resolve(request);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw new UnprocessableEntityException(INVALID_CREDENTIALS);
      }
      throw error;
    }
    if (!result) {
      throw new UnauthorizedException();
    }
    this.store(request, result);
    return true;
  }
}
