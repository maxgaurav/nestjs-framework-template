import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export const APP_SECRET_KEY = 'APP_SECRET';
export const MFA_KEY = 'MFA_ENCRYPTION_KEY';
export const MFA_PREVIOUS_KEYS = 'MFA_PREVIOUS_ENCRYPTION_KEYS';

/** What rotating APP_SECRET breaks; printed when an existing secret is replaced */
export const APP_SECRET_ROTATION_WARNING = [
  'APP_SECRET was replaced. Rotating it:',
  '  - logs out every session (they are signed with it);',
  '  - makes values encrypted with HashEncryptService undecryptable;',
  '  - changes storage signing keys derived from it (when STORAGE_SIGNING_KEYS is empty),',
  '    so outstanding signed links stop working.',
].join('\n');

/** What rotating MFA_ENCRYPTION_KEY does; printed when an existing key is replaced */
export const MFA_KEY_ROTATION_NOTE = [
  `${MFA_KEY} was replaced; the old key now leads ${MFA_PREVIOUS_KEYS}.`,
  '  Enrolled authenticators keep working: each secret moves to the new key at its next code.',
  '  Drop an old key only once no secret uses it.',
].join('\n');

export class AppSecretExistsError extends Error {
  constructor(envFile: string, key = APP_SECRET_KEY) {
    super(
      `${key} is already set in ${envFile}. Use --force to replace it (see the rotation warning in --help).`,
    );
  }
}

export interface GenerateAppSecretResult {
  envFile: string;
  /** An existing non-empty secret was overwritten */
  replaced: boolean;
  /** The env file did not exist and was created */
  created: boolean;
}

const lineOf = (key: string) => new RegExp(`^\\s*${key}\\s*=(.*)$`);

/** Current value of a variable (APP_SECRET by default) in env-file text, without quotes; '' when absent or empty */
export const readEnvValue = (envText: string, key = APP_SECRET_KEY): string => {
  const pattern = lineOf(key);
  for (const line of envText.split(/\r?\n/)) {
    const match = pattern.exec(line);
    if (match) {
      return (match[1] ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return '';
};

/**
 * Sets a variable (APP_SECRET by default) in env-file text: replaces its line in place, or
 * appends it. Every other line (and the line endings) is kept as is.
 */
export const upsertEnvValue = (
  envText: string,
  secret: string,
  key = APP_SECRET_KEY,
): string => {
  const eol = envText.includes('\r\n') ? '\r\n' : '\n';
  const lines = envText.length > 0 ? envText.split(/\r?\n/) : [];
  const pattern = lineOf(key);
  const index = lines.findIndex((line) => pattern.test(line));

  if (index >= 0) {
    lines[index] = `${key}=${secret}`;
    return lines.join(eol);
  }

  // Append before the trailing empty line, keeping a final newline
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.splice(lines.length - 1, 0, `${key}=${secret}`);
    return lines.join(eol);
  }
  return [...lines, `${key}=${secret}`, ''].join(eol);
};

/**
 * Generates and stores APP_SECRET. Pure file work: no app config, so it can create the very
 * first secret of a fresh environment.
 */
@Injectable()
export class GenerateAppSecretService {
  /** 32 random bytes as 64 hex characters */
  public generate(): string {
    return randomBytes(32).toString('hex');
  }

  public writeToEnvFile(
    envFile: string,
    secret: string,
    force = false,
  ): GenerateAppSecretResult {
    const created = !existsSync(envFile);
    const current = created ? '' : readFileSync(envFile, 'utf8');
    const replaced = readEnvValue(current) !== '';

    if (replaced && !force) {
      throw new AppSecretExistsError(envFile);
    }

    // writeFileSync on an existing file keeps its mode
    writeFileSync(envFile, upsertEnvValue(current, secret));
    return { envFile, replaced, created };
  }

  /**
   * Stores MFA_ENCRYPTION_KEY. Replacing one (`force`) keeps the old key first in
   * MFA_PREVIOUS_ENCRYPTION_KEYS, so the secrets it encrypted can still be read.
   */
  public writeMfaKeyToEnvFile(
    envFile: string,
    key: string,
    force = false,
  ): GenerateAppSecretResult {
    const created = !existsSync(envFile);
    let text = created ? '' : readFileSync(envFile, 'utf8');
    const previous = readEnvValue(text, MFA_KEY);
    const replaced = previous !== '';

    if (replaced && !force) {
      throw new AppSecretExistsError(envFile, MFA_KEY);
    }
    if (replaced) {
      const older = readEnvValue(text, MFA_PREVIOUS_KEYS);
      text = upsertEnvValue(
        text,
        [previous, ...older.split(',')].filter(Boolean).join(','),
        MFA_PREVIOUS_KEYS,
      );
    }
    writeFileSync(envFile, upsertEnvValue(text, key, MFA_KEY));
    return { envFile, replaced, created };
  }
}
