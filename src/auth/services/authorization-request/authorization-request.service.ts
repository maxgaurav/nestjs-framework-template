import { Injectable } from '@nestjs/common';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import type { AuthorizationDto } from '../../dtos/authorization.dto.js';
import { GrantTypes } from '../../grant-types/grant-type-implementation.js';
import {
  AuthorizationErrorCode,
  AuthorizationRedirectError,
} from '../../errors/authorization-redirect-error/authorization-redirect.error.js';
import { PKCE_METHOD, S256_CHALLENGE } from '../../helpers/pkce/pkce.js';
import type { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';

/** What `AuthorizationRequestService.problem` finds wrong, or null */
export type AuthorizationRequestProblem =
  | [AuthorizationErrorCode, string]
  | null;

/**
 * The checks on an authorization request once its client and redirect URI are valid
 * (`AuthorizationDto`); a refusal is redirected back to the client.
 */
@Injectable()
export class AuthorizationRequestService {
  constructor(private readonly clientRepo: ClientRepository) {}

  /** Throws an `AuthorizationRedirectError` unless the request can be shown the sign-in page */
  public async assertAcceptable(request: AuthorizationDto): Promise<void> {
    const client = await this.clientRepo.findOrFail(request.client_id);
    const problem = authorizationRequestProblem(request, client);
    if (problem) {
      throw new AuthorizationRedirectError(
        request.redirect_uri,
        problem[0],
        problem[1],
        typeof request.state === 'string' ? request.state : null,
      );
    }
  }
}

/**
 * - `response_type` must be `code` (RFC 6749 §4.1.1);
 * - the client must be registered for a code flow (`pkce` or `authorization-code`);
 * - a code challenge uses `S256` (`plain` refused) and has its shape;
 * - a public client must send one (PKCE is how it proves it redeems its own code).
 */
export const authorizationRequestProblem = (
  request: AuthorizationDto,
  client: Pick<ClientEntity, 'grant_type' | 'secret'>,
): AuthorizationRequestProblem => {
  if (request.response_type === undefined || request.response_type === '') {
    return ['invalid_request', 'response_type is required'];
  }
  if (request.response_type !== 'code') {
    return [
      'unsupported_response_type',
      'Only response_type=code is supported',
    ];
  }
  if (
    client.grant_type !== GrantTypes.PKCE &&
    client.grant_type !== GrantTypes.AuthorizationCode
  ) {
    return [
      'unauthorized_client',
      'The client is not registered for the authorization code flow',
    ];
  }
  const { code_challenge: challenge, code_challenge_method: method } = request;
  if (challenge === undefined) {
    if (method !== undefined) {
      return [
        'invalid_request',
        'code_challenge_method without code_challenge',
      ];
    }
    return client.secret === null
      ? ['invalid_request', 'A public client must send a PKCE code_challenge']
      : null;
  }
  if (method !== PKCE_METHOD) {
    return [
      'invalid_request',
      `code_challenge_method must be ${PKCE_METHOD} (plain is not supported)`,
    ];
  }
  if (typeof challenge !== 'string' || !S256_CHALLENGE.test(challenge)) {
    return [
      'invalid_request',
      'code_challenge must be the base64url SHA-256 of the verifier, without padding',
    ];
  }
  return null;
};
