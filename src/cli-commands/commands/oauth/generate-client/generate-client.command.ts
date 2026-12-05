import { Command, CommandRunner, Option } from 'nest-commander';
import { $enum } from 'ts-enum-util';
import { GenerateClientService } from './generate-client.service.js';
import { parseTokenTtl } from '../../../../auth/helpers/token-lifetime/token-lifetime.js';
import { GrantTypes } from '../../../../auth/grant-types/grant-type-implementation.js';

interface GenerateClientOptions {
  redirectUri?: string[];
  public?: boolean;
  scope?: string[];
  /** Validated `seconds|none`: nest-commander turns a parser's null into "" */
  accessTtl?: string;
  refreshTtl?: string;
}

@Command({
  name: 'oauth:generate-client',
  arguments: '<name> <grantType>',
  description: 'Generate a new client id and secret',
  argsDescription: {
    name: 'Name of the client',
    grantType: `Grant type of the client (${$enum(GrantTypes).getValues().join(', ')})`,
  },
})
export class GenerateClientCommand extends CommandRunner {
  constructor(private readonly service: GenerateClientService) {
    super();
  }

  async run(
    [name, grantType]: string[],
    options: GenerateClientOptions = {},
  ): Promise<void> {
    if (!name) {
      throw new Error('A client name is required');
    }
    if (!$enum(GrantTypes).isValue(grantType)) {
      throw new Error(
        `Invalid grant type "${grantType}". Allowed: ${$enum(GrantTypes).getValues().join(', ')}`,
      );
    }
    await this.service.generateClient(name, grantType, {
      redirectUris: options.redirectUri ?? [],
      isPublic: options.public ?? false,
      scopes: options.scope ?? [],
      ...(options.accessTtl === undefined
        ? {}
        : { accessTtl: parseTokenTtl(options.accessTtl) }),
      ...(options.refreshTtl === undefined
        ? {}
        : { refreshTtl: parseTokenTtl(options.refreshTtl) }),
    });
  }

  @Option({
    flags: '--redirect-uri <uri>',
    description:
      'A redirect URI the client may receive codes on (exact match); repeat for more',
  })
  parseRedirectUri(value: string, previous: string[] = []): string[] {
    return [...previous, value];
  }

  @Option({
    flags: '--public',
    description: `A public client (SPA or native app): no secret, ${GrantTypes.PKCE} only`,
  })
  parsePublic(): boolean {
    return true;
  }

  @Option({
    flags: '--scope <scope>',
    description: 'A scope the client may request; repeat for more',
  })
  parseScope(value: string, previous: string[] = []): string[] {
    return [...previous, value];
  }

  @Option({
    flags: '--access-ttl <seconds|none>',
    description:
      'Access token lifetime in seconds, or "none" to never expire (default 30 days)',
  })
  parseAccessTtl(value: string): string {
    parseTokenTtl(value);
    return value;
  }

  @Option({
    flags: '--refresh-ttl <seconds|none>',
    description:
      'Refresh token lifetime in seconds, or "none" to never expire (default 30 days)',
  })
  parseRefreshTtl(value: string): string {
    parseTokenTtl(value);
    return value;
  }
}
