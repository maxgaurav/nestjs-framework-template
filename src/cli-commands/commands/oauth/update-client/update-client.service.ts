import { Injectable, Logger } from '@nestjs/common';
import { UseCls } from 'nestjs-cls';
import { isUUID } from 'class-validator';
import {
  type ClientRegistrationChanges,
  ClientRepository,
} from '../../../../repositories/client/client.repository.js';
import { clientRegistrationProblems } from '../../../../auth/helpers/client-registration-problems/client-registration-problems.js';

@Injectable()
export class UpdateClientService {
  constructor(
    private readonly clientRepo: ClientRepository,
    private logger: Logger,
  ) {}

  @UseCls<[...args: any[]]>({
    generateId: true,
    idGenerator: () => crypto.randomUUID(),
    setup: (cls) => cls.set('type', 'COMMAND'),
  })
  public async updateClient(
    clientId: string,
    changes: ClientRegistrationChanges,
  ) {
    const lists = [
      changes.addRedirectUris,
      changes.removeRedirectUris,
      changes.addScopes,
      changes.removeScopes,
    ];
    if (lists.every((list) => !list?.length)) {
      throw new Error(
        'Nothing to change: pass --add-redirect-uri, --remove-redirect-uri, --add-scope or --remove-scope',
      );
    }
    // Only added values are checked: removing a value that no longer passes must stay possible
    const problems = clientRegistrationProblems({
      redirectUris: changes.addRedirectUris ?? [],
      scopes: changes.addScopes ?? [],
    });
    if (problems.length > 0) {
      throw new Error(
        `Invalid client registration:\n- ${problems.join('\n- ')}`,
      );
    }

    const client = isUUID(clientId)
      ? await this.clientRepo.find(clientId)
      : null;
    if (!client) {
      throw new Error(`Client "${clientId}" not found`);
    }

    const updated = await this.clientRepo.updateRegistration(client, changes);
    this.logger.log(
      {
        clientId: updated.id,
        grantType: updated.grant_type,
        isPublic: updated.is_public,
        redirectUris: updated.redirect_uris,
        scopes: updated.scopes,
      },
      'Client',
    );
    return updated;
  }
}
