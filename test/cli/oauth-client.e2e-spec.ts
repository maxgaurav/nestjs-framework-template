import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { vi } from 'vitest';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { clientFactory } from '../factories/client.factory.js';
import { GrantTypes } from '../../src/auth/grant-types/grant-type-implementation.js';
import {
  ClientRepository,
  hashClientSecret,
} from '../../src/repositories/client/client.repository.js';
import { GenerateClientService } from '../../src/cli-commands/commands/oauth/generate-client/generate-client.service.js';
import { UpdateClientService } from '../../src/cli-commands/commands/oauth/update-client/update-client.service.js';
import { EntityManager } from '@mikro-orm/postgresql';
import { TransactionProviderService } from '../../src/transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { ClientEntity } from '../../src/databases/entities/oauth/client.entity.js';

/**
 * The services behind `oauth:generate-client` and `oauth:client:update`, against the real
 * database (the commands only parse options and call them)
 */
describe('OAuth client CLI (e2e)', () => {
  let app: NestExpressApplication;
  let generate: GenerateClientService;
  let update: UpdateClientService;
  const logger = {
    log: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  } as unknown as Logger;

  beforeAll(async () => {
    [app] = await basicE2eSetup();
    const repository = app.get(ClientRepository);
    const transactions = app.get(TransactionProviderService);
    generate = new GenerateClientService(repository, transactions, logger);
    update = new UpdateClientService(repository, transactions, logger);
  });

  afterAll(async () => {
    await app.close();
  });

  /** The client as stored, not the managed instance */
  const reload = (client: ClientEntity) => {
    const em = app.get(EntityManager);
    em.clear();
    return em.findOneOrFail(ClientEntity, client.id);
  };
  const clientCount = () => app.get(EntityManager).count(ClientEntity);

  describe('oauth:generate-client', () => {
    it('creates a public pkce client with redirect URIs and scopes, without a secret', () =>
      managedTransaction(app, async () => {
        const created = await generate.generateClient('SPA', GrantTypes.PKCE, {
          redirectUris: [
            'https://app.example.com/callback',
            'http://localhost:4200/callback',
          ],
          isPublic: true,
          scopes: ['orders:read'],
        });
        const client = await reload(created.client);

        expect(created.secret).toBeNull();
        expect(client.secret).toBeNull();
        expect(client.is_public).toBe(true);
        expect(client.redirect_uris).toEqual([
          'https://app.example.com/callback',
          'http://localhost:4200/callback',
        ]);
        expect(client.scopes).toEqual(['orders:read']);
      }));

    it('gives a confidential client a secret, stores only its hash, and empty lists by default', () =>
      managedTransaction(app, async () => {
        const created = await generate.generateClient(
          'Server',
          GrantTypes.AuthorizationCode,
        );
        const client = await reload(created.client);

        expect(created.secret).toMatch(/^[0-9a-f]{80}$/);
        expect(client.secret).toEqual(hashClientSecret(created.secret!));
        expect(logger.log).toHaveBeenCalledWith(
          expect.objectContaining({ clientSecret: created.secret }),
          'Client',
        );
        expect(client.is_public).toBe(false);
        expect(client.redirect_uris).toEqual([]);
        expect(client.scopes).toEqual([]);
      }));

    it('gives tokens 30-day lifetimes by default, or the ones given ("none" never expires)', () =>
      managedTransaction(app, async () => {
        const standard = await reload(
          (await generate.generateClient('Default', GrantTypes.PKCE)).client,
        );
        const custom = await reload(
          (
            await generate.generateClient('Custom', GrantTypes.PKCE, {
              accessTtl: 900,
              refreshTtl: null,
            })
          ).client,
        );

        expect([standard.access_ttl, standard.refresh_ttl]).toEqual([
          2592000, 2592000,
        ]);
        expect([custom.access_ttl, custom.refresh_ttl]).toEqual([900, null]);
      }));

    it.each([
      [{ redirectUris: ['http://app.example.com/callback'] }, 'must use https'],
      [{ redirectUris: ['https://app.example.com/cb#x'] }, 'fragment'],
      [{ isPublic: true }, 'Only pkce clients can be public'],
      [{ scopes: ['two words'] }, 'is not a valid scope'],
    ])('refuses an invalid registration %o', (registration, problem) =>
      managedTransaction(app, async () => {
        const before = await clientCount();
        await expect(
          generate.generateClient(
            'Bad',
            GrantTypes.AuthorizationCode,
            registration,
          ),
        ).rejects.toThrow(problem);
        expect(await clientCount()).toEqual(before);
      }),
    );
  });

  describe('oauth:client:update', () => {
    it('adds and removes redirect URIs and scopes', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE, {
          redirectUris: ['https://old.example.com/callback'],
          scopes: ['a', 'b'],
        });

        await update.updateClient(client.id, {
          addRedirectUris: ['https://new.example.com/callback'],
          removeRedirectUris: ['https://old.example.com/callback'],
          addScopes: ['c', 'a'],
          removeScopes: ['b'],
        });

        const updated = await reload(client);
        expect(updated.redirect_uris).toEqual([
          'https://new.example.com/callback',
        ]);
        expect(updated.scopes).toEqual(['a', 'c']);
      }));

    it('sets the lifetimes given and keeps the others', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE, {
          accessTtl: 600,
          refreshTtl: 3600,
        });

        await update.updateClient(client.id, { accessTtl: null });
        expect(await reload(client)).toEqual(
          expect.objectContaining({ access_ttl: null, refresh_ttl: 3600 }),
        );

        await update.updateClient(client.id, { refreshTtl: 7200 });
        expect(await reload(client)).toEqual(
          expect.objectContaining({ access_ttl: null, refresh_ttl: 7200 }),
        );
      }));

    it('refuses an invalid redirect URI and leaves the client unchanged', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE);

        await expect(
          update.updateClient(client.id, {
            addRedirectUris: ['javascript:alert(1)'],
          }),
        ).rejects.toThrow('forbidden scheme');
        expect((await reload(client)).redirect_uris).toEqual(
          client.redirect_uris,
        );
      }));

    it.each(['00000000-0000-4000-8000-000000000000', 'not-a-uuid'])(
      'fails for an unknown client %s',
      (clientId) =>
        managedTransaction(app, async () => {
          await expect(
            update.updateClient(clientId, { addScopes: ['a'] }),
          ).rejects.toThrow('not found');
        }),
    );

    it('rotates the secret: the new one authenticates, the old one stops', () =>
      managedTransaction(app, async () => {
        const repository = app.get(ClientRepository);
        const client = await clientFactory(app, GrantTypes.AuthorizationCode);

        const { secret } = await update.updateClient(
          client.id,
          {},
          { rotateSecret: true },
        );

        expect(secret).toMatch(/^[0-9a-f]{80}$/);
        expect(secret).not.toEqual(client.plainSecret);
        expect(
          await repository.findForIdAndSecret(client.id, secret!),
        ).not.toBeNull();
        expect(
          await repository.findForIdAndSecret(client.id, client.plainSecret!),
        ).toBeNull();
      }));

    it('refuses to rotate the secret of a public client', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE, {
          isPublic: true,
        });
        await expect(
          update.updateClient(client.id, {}, { rotateSecret: true }),
        ).rejects.toThrow('public');
        expect((await reload(client)).secret).toBeNull();
      }));

    it('fails when nothing would change', () =>
      managedTransaction(app, async () => {
        const client = await clientFactory(app, GrantTypes.PKCE);
        await expect(update.updateClient(client.id, {})).rejects.toThrow(
          'Nothing to change',
        );
      }));
  });

  // The query behind the production boot warning (TokenLifetimeWarningService)
  it('finds the active clients whose access or refresh tokens never expire', () =>
    managedTransaction(app, async () => {
      const expiring = await clientFactory(app, GrantTypes.PKCE);
      const noAccessExpiry = await clientFactory(app, GrantTypes.PKCE, {
        accessTtl: null,
      });
      const noRefreshExpiry = await clientFactory(app, GrantTypes.PKCE, {
        refreshTtl: null,
      });
      const revoked = await clientFactory(app, GrantTypes.PKCE, {
        accessTtl: null,
        refreshTtl: null,
      });
      app.get(ClientRepository).revoke(revoked);
      await app.get(EntityManager).flush();

      const found = (
        await app.get(ClientRepository).findActiveWithoutExpiry()
      ).map((client) => client.id);

      expect(found).toEqual(
        expect.arrayContaining([noAccessExpiry.id, noRefreshExpiry.id]),
      );
      expect(found).not.toContain(expiring.id);
      expect(found).not.toContain(revoked.id);
    }));
});
