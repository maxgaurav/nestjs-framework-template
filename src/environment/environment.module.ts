import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { systemConfig } from './configs/system.js';
import { databaseConfig } from './configs/databases.js';
import { clusterConfig } from './configs/cluster.js';
import { resolveEnvFilePath } from '../helpers/utils/check-env-file.js';
import { mailConfig } from './configs/mail.js';
import { sessionConfig } from './configs/session.js';
import { viewConfig } from './configs/view.js';
import { storageConfig } from './configs/storage.js';
import { corsConfig } from './configs/cors.js';
import { rateLimitConfig } from './configs/rate-limit.js';
import { passwordHashingConfig } from './configs/password-hashing.js';
import { mfaConfig } from './configs/mfa.js';

const envFileName = resolveEnvFilePath();

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [
        systemConfig,
        databaseConfig,
        clusterConfig,
        mailConfig,
        sessionConfig,
        viewConfig,
        storageConfig,
        corsConfig,
        rateLimitConfig,
        passwordHashingConfig,
        mfaConfig,
      ],
      envFilePath: envFileName,
      isGlobal: true,
    }),
  ],
  providers: [ConfigService],
  exports: [ConfigService],
})
export class EnvironmentModule {}
