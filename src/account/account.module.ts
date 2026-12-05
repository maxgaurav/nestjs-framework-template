import { Module } from '@nestjs/common';
import { MfaController } from './controllers/mfa/mfa.controller.js';
import { PasskeysController } from './controllers/passkeys/passkeys.controller.js';
import { AccountMfaService } from './services/account-mfa/account-mfa.service.js';
import { AccountPasskeysService } from './services/account-passkeys/account-passkeys.service.js';

/** The signed-in user's own account API (`/api/v1/me/…`): two-factor authentication, passkeys */
@Module({
  controllers: [MfaController, PasskeysController],
  providers: [AccountMfaService, AccountPasskeysService],
})
export class AccountModule {}
