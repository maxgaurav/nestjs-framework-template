import { Injectable } from '@nestjs/common';
import {
  isUUID,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { ValidatorDecorator } from '../../../helpers/base-validator/base-validator.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';

@ValidatorConstraint({ async: true, name: 'ClientIdExists' })
@Injectable()
export class ClientIdExistsValidator implements ValidatorConstraintInterface {
  constructor(protected clientRepo: ClientRepository) {}

  /**
   * @inheritDoc
   * @param value
   * @param validationArguments
   */
  @LoggingDecorator({
    messageBefore: 'Checking if client id is valid',
  })
  public async validate(value: string | null | undefined): Promise<boolean> {
    // Not a UUID: @IsUUID reports it, and the lookup would fail in the database (500)
    if (!value || !isUUID(value)) {
      return true;
    }

    // An active client. Whether it may use the authorization page is checked once the redirect
    // URI is known to be its own, so that refusal can go back to the client
    // (AuthorizationRequestService).
    return this.clientRepo
      .find(value)
      .then((result) => !!result && !result.is_revoked);
  }

  defaultMessage(): string {
    return 'The client id is not valid';
  }
}

export const ClientIdExists = ValidatorDecorator(ClientIdExistsValidator);
