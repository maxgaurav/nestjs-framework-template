import { Command, CommandRunner, Option } from 'nest-commander';
import { UpdateClientService } from './update-client.service.js';
import { parseTokenTtl } from '../../../../auth/helpers/token-lifetime/token-lifetime.js';

interface UpdateClientOptions {
  addRedirectUri?: string[];
  removeRedirectUri?: string[];
  addScope?: string[];
  removeScope?: string[];
  rotateSecret?: boolean;
  /** Validated `seconds|none`: nest-commander turns a parser's null into "" */
  accessTtl?: string;
  refreshTtl?: string;
}

const collect = (value: string, previous: string[] = []): string[] => [
  ...previous,
  value,
];

@Command({
  name: 'oauth:client:update',
  arguments: '<clientId>',
  description:
    "Add or remove a client's redirect URIs and scopes, set its token lifetimes, or rotate its secret",
  argsDescription: { clientId: 'Id of the client' },
})
export class UpdateClientCommand extends CommandRunner {
  constructor(private readonly service: UpdateClientService) {
    super();
  }

  async run(
    [clientId]: string[],
    options: UpdateClientOptions = {},
  ): Promise<void> {
    if (!clientId) {
      throw new Error('A client id is required');
    }
    await this.service.updateClient(
      clientId,
      {
        addRedirectUris: options.addRedirectUri ?? [],
        removeRedirectUris: options.removeRedirectUri ?? [],
        addScopes: options.addScope ?? [],
        removeScopes: options.removeScope ?? [],
        ...(options.accessTtl === undefined
          ? {}
          : { accessTtl: parseTokenTtl(options.accessTtl) }),
        ...(options.refreshTtl === undefined
          ? {}
          : { refreshTtl: parseTokenTtl(options.refreshTtl) }),
      },
      { rotateSecret: options.rotateSecret ?? false },
    );
  }

  @Option({
    flags: '--add-redirect-uri <uri>',
    description: 'Register a redirect URI; repeat for more',
  })
  parseAddRedirectUri(value: string, previous?: string[]): string[] {
    return collect(value, previous);
  }

  @Option({
    flags: '--remove-redirect-uri <uri>',
    description: 'Unregister a redirect URI (exact string); repeat for more',
  })
  parseRemoveRedirectUri(value: string, previous?: string[]): string[] {
    return collect(value, previous);
  }

  @Option({
    flags: '--add-scope <scope>',
    description: 'Allow a scope; repeat for more',
  })
  parseAddScope(value: string, previous?: string[]): string[] {
    return collect(value, previous);
  }

  @Option({
    flags: '--remove-scope <scope>',
    description: 'Remove a scope; repeat for more',
  })
  parseRemoveScope(value: string, previous?: string[]): string[] {
    return collect(value, previous);
  }

  @Option({
    flags: '--rotate-secret',
    description:
      'Issue a new secret (printed once); the old one stops working at once',
  })
  parseRotateSecret(): boolean {
    return true;
  }

  @Option({
    flags: '--access-ttl <seconds|none>',
    description: 'Access token lifetime in seconds, or "none" to never expire',
  })
  parseAccessTtl(value: string): string {
    parseTokenTtl(value);
    return value;
  }

  @Option({
    flags: '--refresh-ttl <seconds|none>',
    description: 'Refresh token lifetime in seconds, or "none" to never expire',
  })
  parseRefreshTtl(value: string): string {
    parseTokenTtl(value);
    return value;
  }
}
