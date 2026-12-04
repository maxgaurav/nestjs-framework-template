import { Module } from '@nestjs/common';
import { GenerateAppSecretCommand } from './commands/generate-app-secret/generate-app-secret.command.js';
import { GenerateAppSecretService } from './commands/generate-app-secret/generate-app-secret.service.js';
import { GenerateOauthKeysCommand } from './commands/oauth/generate-private-keys/generate-oauth-keys.command.js';
import { GenerateOauthKeysService } from './commands/oauth/generate-private-keys/generate-oauth-keys.service.js';
import { DropPreviousKeyCommand } from './commands/oauth/drop-previous-key/drop-previous-key.command.js';
import { DropPreviousKeyService } from './commands/oauth/drop-previous-key/drop-previous-key.service.js';

/**
 * Commands that must run without the app's configuration (no EnvironmentModule, no database):
 * app:generate-secret creates the APP_SECRET that the configuration requires, and
 * oauth:generate-keys creates the JWT keys the app requires at boot, and oauth:keys:drop-previous
 * removes a previous key that would stop it from booting.
 */
@Module({
  providers: [
    GenerateAppSecretService,
    GenerateAppSecretCommand,
    GenerateOauthKeysService,
    GenerateOauthKeysCommand,
    DropPreviousKeyService,
    DropPreviousKeyCommand,
  ],
})
export class StandaloneCommandsModule {}

/** Command names served by StandaloneCommandsModule */
export const STANDALONE_COMMANDS: readonly string[] = [
  'app:generate-secret',
  'oauth:generate-keys',
  'oauth:keys:drop-previous',
];
