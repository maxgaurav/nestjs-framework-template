import { Injectable, Logger } from '@nestjs/common';
import { UseCls } from 'nestjs-cls';
import { TransactionProviderService } from '../../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { isUUID } from 'class-validator';
import {
  type ClientRegistrationChanges,
  ClientRepository,
} from '../../../../repositories/client/client.repository.js';
import { ClientEntity } from '../../../../databases/entities/oauth/client.entity.js';
import {
  clientRegistrationProblems,
  tokenDeliveryProblems,
} from '../../../../auth/helpers/client-registration-problems/client-registration-problems.js';
import { TokenDelivery } from '../../../../auth/helpers/token-delivery/token-delivery.js';
import { assertNoCookieConflicts } from '../cookie-conflicts.js';

@Injectable()
export class UpdateClientService {
  constructor(
    private readonly clientRepo: ClientRepository,
    private readonly transactions: TransactionProviderService,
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
    { rotateSecret = false }: { rotateSecret?: boolean } = {},
  ): Promise<{ client: ClientEntity; secret: string | null }> {
    const lists = [
      changes.addRedirectUris,
      changes.removeRedirectUris,
      changes.addScopes,
      changes.removeScopes,
      changes.addOrigins,
      changes.removeOrigins,
    ];
    const values = [
      changes.accessTtl,
      changes.refreshTtl,
      changes.tokenDelivery,
      changes.cookieSlug,
      changes.requireMfa,
      changes.allowSilentLogin,
    ];
    if (
      !rotateSecret &&
      lists.every((list) => !list?.length) &&
      values.every((value) => value === undefined)
    ) {
      throw new Error(
        'Nothing to change: pass --add-redirect-uri, --remove-redirect-uri, --add-scope, --remove-scope, --add-origin, --remove-origin, --token-delivery, --cookie-slug, --require-mfa, --allow-silent-login, --access-ttl, --refresh-ttl or --rotate-secret',
      );
    }
    // Only added values are checked: removing a value that no longer passes must stay possible
    const problems = clientRegistrationProblems({
      redirectUris: changes.addRedirectUris ?? [],
      scopes: changes.addScopes ?? [],
      allowedOrigins: changes.addOrigins ?? [],
    });
    if (problems.length > 0) {
      throw new Error(
        `Invalid client registration:\n- ${problems.join('\n- ')}`,
      );
    }

    const { client: updated, secret } = await this.transactions.createManaged(
      async () => {
        const client = isUUID(clientId)
          ? await this.clientRepo.find(clientId)
          : null;
        if (!client) {
          throw new Error(`Client "${clientId}" not found`);
        }

        if (rotateSecret && client.is_public) {
          throw new Error(`Client "${clientId}" is public and has no secret`);
        }

        this.clientRepo.updateRegistration(client, changes);
        // The delivery settings are checked as they stand after the change
        const deliveryProblems = tokenDeliveryProblems({
          grantType: client.grant_type,
          isPublic: client.is_public,
          tokenDelivery: client.token_delivery,
          cookieSlug: client.cookie_slug,
          allowedOrigins: client.allowed_origins,
        });
        if (deliveryProblems.length > 0) {
          throw new Error(
            `Invalid client registration:\n- ${deliveryProblems.join('\n- ')}`,
          );
        }
        if (client.token_delivery === TokenDelivery.Cookie) {
          await assertNoCookieConflicts(
            this.clientRepo,
            client.allowed_origins,
            client.cookie_slug,
            client.id,
          );
        }
        return {
          client,
          secret: rotateSecret ? this.clientRepo.rotateSecret(client) : null,
        };
      },
    );
    this.logger.log(
      {
        clientId: updated.id,
        // Shown this once: only its hash is stored
        ...(secret === null ? {} : { clientSecret: secret }),
        grantType: updated.grant_type,
        isPublic: updated.is_public,
        redirectUris: updated.redirect_uris,
        scopes: updated.scopes,
        accessTtl: updated.access_ttl,
        refreshTtl: updated.refresh_ttl,
        tokenDelivery: updated.token_delivery,
        cookieSlug: updated.cookie_slug,
        allowedOrigins: updated.allowed_origins,
        requireMfa: updated.require_mfa,
        allowSilentLogin: updated.allow_silent_login,
      },
      'Client',
    );
    return { client: updated, secret };
  }
}
