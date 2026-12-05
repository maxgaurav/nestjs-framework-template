import { Command, CommandRunner, Option } from 'nest-commander';
import { UpdateClientService } from './update-client.service.js';
import { $enum } from 'ts-enum-util';
import { TokenDelivery } from '../../../../auth/helpers/token-delivery/token-delivery.js';
import { parseTokenTtl } from '../../../../auth/helpers/token-lifetime/token-lifetime.js';

interface UpdateClientOptions {
  addRedirectUri?: string[];
  removeRedirectUri?: string[];
  addScope?: string[];
  removeScope?: string[];
  rotateSecret?: boolean;
  tokenDelivery?: TokenDelivery;
  cookieSlug?: string;
  addOrigin?: string[];
  removeOrigin?: string[];
  /** Validated `on|off` */
  requireMfa?: string;
  /** Validated `on|off` */
  allowSilentLogin?: string;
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
        addOrigins: options.addOrigin ?? [],
        removeOrigins: options.removeOrigin ?? [],
        ...(options.tokenDelivery === undefined
          ? {}
          : { tokenDelivery: options.tokenDelivery }),
        ...(options.cookieSlug === undefined
          ? {}
          : {
              cookieSlug:
                options.cookieSlug === 'none' ? null : options.cookieSlug,
            }),
        ...(options.accessTtl === undefined
          ? {}
          : { accessTtl: parseTokenTtl(options.accessTtl) }),
        ...(options.refreshTtl === undefined
          ? {}
          : { refreshTtl: parseTokenTtl(options.refreshTtl) }),
        ...(options.requireMfa === undefined
          ? {}
          : { requireMfa: options.requireMfa === 'on' }),
        ...(options.allowSilentLogin === undefined
          ? {}
          : { allowSilentLogin: options.allowSilentLogin === 'on' }),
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
    flags: '--add-origin <origin>',
    description: 'Allow an origin for a cookie client; repeat for more',
  })
  parseAddOrigin(value: string, previous?: string[]): string[] {
    return collect(value, previous);
  }

  @Option({
    flags: '--remove-origin <origin>',
    description: 'Remove an allowed origin; repeat for more',
  })
  parseRemoveOrigin(value: string, previous?: string[]): string[] {
    return collect(value, previous);
  }

  @Option({
    flags: '--require-mfa <on|off>',
    description:
      'Whether users must pass a second factor (authenticator or user-verified passkey) to sign in',
  })
  parseRequireMfa(value: string): string {
    if (value !== 'on' && value !== 'off') {
      throw new Error(`Invalid --require-mfa "${value}". Allowed: on, off`);
    }
    return value;
  }

  @Option({
    flags: '--allow-silent-login <on|off>',
    description:
      'Whether a browser already signed in to the authorization server skips the login form',
  })
  parseAllowSilentLogin(value: string): string {
    if (value !== 'on' && value !== 'off') {
      throw new Error(
        `Invalid --allow-silent-login "${value}". Allowed: on, off`,
      );
    }
    return value;
  }

  @Option({
    flags: '--token-delivery <delivery>',
    description: `Where tokens go: ${Object.values(TokenDelivery).join(' or ')}`,
  })
  parseTokenDelivery(value: string): TokenDelivery {
    if (!$enum(TokenDelivery).isValue(value)) {
      throw new Error(
        `Invalid token delivery "${value}". Allowed: ${Object.values(TokenDelivery).join(', ')}`,
      );
    }
    return value;
  }

  @Option({
    flags: '--cookie-slug <slug>',
    description:
      'Names a cookie client\'s cookies (1 to 20 a-z, 0-9, -); "none" removes it',
  })
  parseCookieSlug(value: string): string {
    return value;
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
