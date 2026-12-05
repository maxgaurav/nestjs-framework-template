import { Injectable } from '@nestjs/common';
import {
  isUUID,
  type ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { ValidatorDecorator } from '../../../helpers/base-validator/base-validator.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import { redirectUriMatches } from '../../helpers/redirect-uri-match/redirect-uri-match.js';

/**
 * The redirect URL of an authorization request must be **exactly** one of the client's
 * registered redirect URIs (RFC 6749 §3.1.2, RFC 9700 §4.1): no prefix matching, no
 * normalisation (trailing slash, case, query all count). Otherwise anyone could send a user's
 * code to their own URL with a real client id. The one exception is the port of loopback IP
 * redirects for native apps (`redirectUriMatches`, RFC 8252 §7.3).
 *
 * An unknown, malformed or missing client id passes here: `ClientIdExists` and `@IsUUID`
 * report it.
 */
@ValidatorConstraint({ async: true, name: 'RedirectUriRegistered' })
@Injectable()
export class RedirectUriRegisteredValidator implements ValidatorConstraintInterface {
  constructor(protected clientRepo: ClientRepository) {}

  /**
   * @inheritDoc
   * @param value
   * @param validationArguments
   */
  @LoggingDecorator({
    messageBefore: 'Checking the redirect URI is registered for the client',
  })
  public async validate(
    value: unknown,
    validationArguments: ValidationArguments,
  ): Promise<boolean> {
    if (typeof value !== 'string') {
      return true;
    }

    const clientId = (validationArguments.object as { client_id?: unknown })
      .client_id;
    if (typeof clientId !== 'string' || !isUUID(clientId)) {
      return true;
    }

    const client = await this.clientRepo.find(clientId);
    return !client || redirectUriMatches(client.redirect_uris, value);
  }

  defaultMessage(): string {
    return 'The redirect URI is not registered for this client';
  }
}

export const RedirectUriRegistered = ValidatorDecorator(
  RedirectUriRegisteredValidator,
);
