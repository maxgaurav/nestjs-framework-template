import type { AuthenticationModuleOptions } from '@nestjs/authentication';
import type {
  MfaConfig,
  PasskeyConfig,
  SystemConfig,
} from '../../../environment/environment-types.interface.js';

/**
 * `@nestjs/authentication` options: only `mfa` and `passkey`, used as checkers by our
 * authorization page and account API. Its sessions, tokens and guard stay unused.
 * The passkey relying party defaults to the authorization server (APP_URL).
 */
export const authenticationOptions = (
  system: Pick<SystemConfig, 'url'>,
  mfa: MfaConfig,
  passkey: PasskeyConfig,
): AuthenticationModuleOptions => {
  const appUrl = new URL(system.url);
  return {
    mfa: {
      encryption: { keys: mfa.encryptionKeys },
      issuer: mfa.issuer,
    },
    passkey: {
      rpId: passkey.rpId ?? appUrl.hostname,
      rpName: passkey.rpName,
      origins: passkey.origins.length > 0 ? passkey.origins : [appUrl.origin],
      // The authenticator must check the user (PIN, biometrics): such a passkey is two factors
      userVerification: 'required',
    },
  };
};
