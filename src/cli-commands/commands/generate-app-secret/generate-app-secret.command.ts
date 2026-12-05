import { Command, CommandRunner, Option } from 'nest-commander';
import { resolveEnvFilePath } from '../../../helpers/utils/check-env-file.js';
import {
  APP_SECRET_ROTATION_WARNING,
  GenerateAppSecretService,
  MFA_KEY,
  MFA_KEY_ROTATION_NOTE,
} from './generate-app-secret.service.js';

interface GenerateAppSecretOptions {
  show?: boolean;
  force?: boolean;
  mfa?: boolean;
}

@Command({
  name: 'app:generate-secret',
  description:
    'Generate a new APP_SECRET (or MFA_ENCRYPTION_KEY with --mfa) and write it to the env file. Replacing an existing APP_SECRET (--force) logs out all sessions, breaks values encrypted with it and invalidates derived signed links; replacing the MFA key keeps the old one in MFA_PREVIOUS_ENCRYPTION_KEYS.',
})
export class GenerateAppSecretCommand extends CommandRunner {
  constructor(private readonly service: GenerateAppSecretService) {
    super();
  }

  run(_params: string[], options: GenerateAppSecretOptions): Promise<void> {
    const secret = this.service.generate();

    if (options.show) {
      // stdout only, so it can be piped into a secret manager
      process.stdout.write(`${secret}\n`);
      return Promise.resolve();
    }

    if (options.mfa) {
      const result = this.service.writeMfaKeyToEnvFile(
        resolveEnvFilePath(),
        secret,
        options.force ?? false,
      );
      console.log(
        `${MFA_KEY} ${result.replaced ? 'replaced' : 'set'} in ${result.envFile}`,
      );
      if (result.replaced) {
        console.warn(MFA_KEY_ROTATION_NOTE);
      }
      return Promise.resolve();
    }

    const result = this.service.writeToEnvFile(
      resolveEnvFilePath(),
      secret,
      options.force ?? false,
    );
    // The value is never printed here, so it does not end up in terminal logs
    console.log(
      `APP_SECRET ${result.replaced ? 'replaced' : 'set'} in ${result.envFile}${result.created ? ' (file created; copy the other settings from .env.example)' : ''}`,
    );
    if (result.replaced) {
      console.warn(APP_SECRET_ROTATION_WARNING);
    }
    return Promise.resolve();
  }

  @Option({
    flags: '--show',
    description: 'Print a new secret without changing any file',
  })
  parseShow(): boolean {
    return true;
  }

  @Option({
    flags: '--mfa',
    description:
      'Generate MFA_ENCRYPTION_KEY (encrypts TOTP secrets) instead of APP_SECRET',
  })
  parseMfa(): boolean {
    return true;
  }

  @Option({
    flags: '--force',
    description:
      'Replace an existing APP_SECRET (see the rotation warning) or MFA key (the old one is kept for reading)',
  })
  parseForce(): boolean {
    return true;
  }
}
