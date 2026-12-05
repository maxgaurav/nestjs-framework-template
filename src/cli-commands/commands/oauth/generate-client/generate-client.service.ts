import { Injectable, Logger } from '@nestjs/common';
import {
  type ClientRegistration,
  ClientRepository,
} from '../../../../repositories/client/client.repository.js';
import { GrantTypes } from '../../../../auth/grant-types/grant-type-implementation.js';
import { UseCls } from 'nestjs-cls';
import { TransactionProviderService } from '../../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import {
  clientRegistrationProblems,
  tokenDeliveryProblems,
  usesRedirectUris,
} from '../../../../auth/helpers/client-registration-problems/client-registration-problems.js';
import { TokenDelivery } from '../../../../auth/helpers/token-delivery/token-delivery.js';
import { assertNoCookieConflicts } from '../cookie-conflicts.js';

@Injectable()
export class GenerateClientService {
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
  public async generateClient(
    name: string,
    grantType: GrantTypes,
    registration: ClientRegistration = {},
  ) {
    const problems = [
      ...clientRegistrationProblems({ grantType, ...registration }),
      ...tokenDeliveryProblems({
        grantType,
        isPublic: registration.isPublic ?? false,
        tokenDelivery: registration.tokenDelivery ?? TokenDelivery.Body,
        cookieSlug: registration.cookieSlug ?? null,
        allowedOrigins: registration.allowedOrigins ?? [],
      }),
    ];
    if (problems.length > 0) {
      throw new Error(
        `Invalid client registration:\n- ${problems.join('\n- ')}`,
      );
    }

    this.logger.debug('Generating client', 'CliCommandModule');
    this.logger.debug(`Name provided: ${name}`, 'CliCommandModule');
    this.logger.debug(`Grant Type provided: ${grantType}`, 'CliCommandModule');
    const created = await this.transactions.createManaged(async () => {
      await assertNoCookieConflicts(
        this.clientRepo,
        registration.allowedOrigins ?? [],
        registration.cookieSlug ?? null,
      );
      return this.clientRepo.createClient(name, grantType, registration);
    });
    const { client } = created;
    this.logger.log(
      {
        clientId: client.id,
        // Shown this once: only its hash is stored
        clientSecret: created.secret,
        grantType: client.grant_type,
        isPublic: client.is_public,
        redirectUris: client.redirect_uris,
        scopes: client.scopes,
        accessTtl: client.access_ttl,
        refreshTtl: client.refresh_ttl,
        tokenDelivery: client.token_delivery,
        cookieSlug: client.cookie_slug,
        allowedOrigins: client.allowed_origins,
        requireMfa: client.require_mfa,
        allowSilentLogin: client.allow_silent_login,
      },
      'Client',
    );
    if (usesRedirectUris(grantType) && client.redirect_uris.length === 0) {
      this.logger.warn(
        `The client has no redirect URIs and cannot start the authorization flow until one is added (oauth:client:update ${client.id} --add-redirect-uri <uri>)`,
        'Client',
      );
    }
    return created;
  }
}
