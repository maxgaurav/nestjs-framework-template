import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import type { SystemConfig } from '../../../environment/environment-types.interface.js';

/**
 * In production, warns at server boot about active clients whose tokens never expire (`access_ttl`
 * or `refresh_ttl` null): a leaked token of theirs works until it is revoked. Boot goes on.
 *
 * Called from `main.ts`, not `onApplicationBootstrap`: CLI commands boot the app too, and
 * `migration:run` on a fresh database runs before `oauth_clients` exists.
 */
@Injectable()
export class TokenLifetimeWarningService {
  private readonly logger = new Logger(TokenLifetimeWarningService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly clientRepo: ClientRepository,
    private readonly transactionProvider: TransactionProviderService,
  ) {}

  public async warnAboutClientsWithoutExpiry(): Promise<void> {
    if (!this.config.getOrThrow<SystemConfig>('system').production) {
      return;
    }
    // Boot has no request context
    const clients = await this.transactionProvider.createManaged(() =>
      this.clientRepo.findActiveWithoutExpiry(),
    );
    if (clients.length === 0) {
      return;
    }
    const names = clients
      .map((client) => {
        const never = [
          client.access_ttl === null ? 'access' : null,
          client.refresh_ttl === null ? 'refresh' : null,
        ].filter(Boolean);
        return `${client.name} (${client.id}: ${never.join(' and ')} tokens)`;
      })
      .join(', ');
    this.logger.warn(
      `OAuth clients whose tokens never expire: ${names}. Set a lifetime with oauth:client:update --access-ttl / --refresh-ttl`,
    );
  }
}
