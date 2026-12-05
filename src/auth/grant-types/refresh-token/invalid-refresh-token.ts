import { UnprocessableEntityException, ValidationError } from '@nestjs/common';

/**
 * The one answer for a refresh token that cannot be exchanged: unknown, expired, rotated,
 * revoked or issued to another client
 */
export const invalidRefreshToken = () =>
  new UnprocessableEntityException([
    {
      property: 'refresh_token',
      constraints: {
        refresh_token: 'The refresh token is invalid or expired',
      },
      children: [],
    },
  ] satisfies ValidationError[]);
