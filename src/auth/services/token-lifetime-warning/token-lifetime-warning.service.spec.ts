import { Logger } from '@nestjs/common';
import { vi } from 'vitest';
import { TokenLifetimeWarningService } from './token-lifetime-warning.service.js';
import type { ConfigService } from '@nestjs/config';
import type { ClientRepository } from '../../../repositories/client/client.repository.js';
import type { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import type { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';

describe('TokenLifetimeWarningService', () => {
  const client = (
    name: string,
    access_ttl: number | null,
    refresh_ttl: number | null,
  ) => ({ id: `${name}-id`, name, access_ttl, refresh_ttl }) as ClientEntity;

  /** The warning logged at boot, or undefined */
  const bootWarning = async (production: boolean, clients: ClientEntity[]) => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const findActiveWithoutExpiry = vi.fn().mockResolvedValue(clients);
    const service = new TokenLifetimeWarningService(
      { getOrThrow: () => ({ production }) } as unknown as ConfigService,
      { findActiveWithoutExpiry } as unknown as ClientRepository,
      {
        createManaged: (callback: () => Promise<unknown>) => callback(),
      } as unknown as TransactionProviderService,
    );
    await service.warnAboutClientsWithoutExpiry();
    const message = warn.mock.calls[0]?.[0] as string | undefined;
    warn.mockRestore();
    return { message, queried: findActiveWithoutExpiry.mock.calls.length > 0 };
  };

  it('names every client the repository finds, and which tokens never expire', async () => {
    const { message } = await bootWarning(true, [
      client('mobile', null, 3600),
      client('spa', 3600, null),
      client('legacy', null, null),
    ]);

    expect(message).toContain('mobile (mobile-id: access tokens)');
    expect(message).toContain('spa (spa-id: refresh tokens)');
    expect(message).toContain('legacy (legacy-id: access and refresh tokens)');
  });

  it('stays quiet when every client has lifetimes', async () => {
    expect((await bootWarning(true, [])).message).toBeUndefined();
  });

  it('does not look outside production', async () => {
    expect(await bootWarning(false, [client('spa', null, null)])).toEqual({
      message: undefined,
      queried: false,
    });
  });
});
