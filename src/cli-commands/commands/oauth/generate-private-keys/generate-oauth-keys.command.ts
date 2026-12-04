import { Command, CommandRunner, Option } from 'nest-commander';
import {
  type GenerateOauthKeysOptions,
  GenerateOauthKeysService,
} from './generate-oauth-keys.service.js';

@Command({
  name: 'oauth:generate-keys',
  description:
    'Generate the RS512 key pair (4096-bit RSA) for bearer tokens in storage/. --rotate replaces it while issued tokens keep working; --force replaces it and invalidates every issued token.',
})
export class GenerateOauthKeysCommand extends CommandRunner {
  constructor(private readonly service: GenerateOauthKeysService) {
    super();
  }

  async run(
    _params: string[],
    options: GenerateOauthKeysOptions = {},
  ): Promise<void> {
    const result = await this.service.generateKeys(options);
    console.log(
      `JWT keys ${result.replaced ? 'replaced' : 'created'}: ${result.privateKeyPath}, ${result.publicKeyPath}`,
    );
    if (result.previousPublicKeyPath) {
      console.log(
        `The previous public key is kept in ${result.previousPublicKeyPath}: tokens it signed keep working. Restart the app, then run oauth:keys:drop-previous once they no longer matter.`,
      );
    } else if (result.replaced) {
      console.warn(
        'Every previously issued access and refresh token is now invalid.',
      );
    }
  }

  @Option({
    flags: '--force',
    description: 'Replace existing keys (invalidates all issued tokens)',
  })
  parseForce(): boolean {
    return true;
  }

  @Option({
    flags: '--rotate',
    description:
      'Replace existing keys, keeping the old public key so issued tokens keep working',
  })
  parseRotate(): boolean {
    return true;
  }
}
