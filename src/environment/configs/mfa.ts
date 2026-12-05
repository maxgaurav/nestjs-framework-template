import { MfaConfig, PasskeyConfig } from '../environment-types.interface.js';
import { requiredEnv } from '../helpers/required-env.js';

/** A comma-separated list, without empty entries */
const list = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

export const mfaConfig = () => {
  const issuer = process.env['MFA_ISSUER'] || 'NestJS Template';
  return {
    mfa: {
      // The first key encrypts, every key decrypts: the previous ones keep enrolled users working
      // after a rotation (secrets move to the new key at their next successful code)
      encryptionKeys: [
        requiredEnv('MFA_ENCRYPTION_KEY'),
        ...list(process.env['MFA_PREVIOUS_ENCRYPTION_KEYS']),
      ],
      issuer,
    } satisfies MfaConfig,
    passkey: {
      // Unset: the host and origin of APP_URL (the authorization server)
      rpId: process.env['PASSKEY_RP_ID'] || null,
      rpName: process.env['PASSKEY_RP_NAME'] || issuer,
      origins: list(process.env['PASSKEY_ORIGINS']),
    } satisfies PasskeyConfig,
  };
};
