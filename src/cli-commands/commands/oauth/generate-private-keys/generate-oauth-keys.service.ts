import { Injectable } from '@nestjs/common';
import { generateKeyPair } from 'node:crypto';
import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  MIN_RSA_BITS,
  rsaBits,
} from '../../../../auth/services/jwt-token-manager/jwt-key-set.js';

const generateRsaKeyPair = promisify(generateKeyPair);

export const PRIVATE_KEY_FILE = 'private-key.pem';
export const PUBLIC_KEY_FILE = 'public-key.pem';
/** Verifies tokens of the replaced pair after `--rotate`, until `oauth:keys:drop-previous` */
export const PREVIOUS_PUBLIC_KEY_FILE = 'previous-public-key.pem';

export class OauthKeysExistError extends Error {
  constructor() {
    super(
      'JWT keys already exist in storage/. Use --rotate to replace them while issued tokens keep working, or --force to replace them and invalidate every issued token.',
    );
  }
}

export class OauthKeysRotationError extends Error {}

export interface GenerateOauthKeysOptions {
  /** Replace the pair; every issued token stops working */
  force?: boolean;
  /** Replace the pair, keeping its public key to verify tokens it signed */
  rotate?: boolean;
}

export interface GenerateOauthKeysResult {
  privateKeyPath: string;
  publicKeyPath: string;
  replaced: boolean;
  /** Set by `--rotate` */
  previousPublicKeyPath: string | null;
}

/**
 * Generates the RS512 key pair (4096-bit RSA) for bearer tokens. Pure file work (no app config,
 * no database), so it can run before the keys the app requires at boot exist.
 */
@Injectable()
export class GenerateOauthKeysService {
  public async generateKeys({
    force = false,
    rotate = false,
  }: GenerateOauthKeysOptions = {}): Promise<GenerateOauthKeysResult> {
    if (force && rotate) {
      throw new OauthKeysRotationError('Use either --force or --rotate');
    }
    const privateKeyPath = this.filePath(PRIVATE_KEY_FILE);
    const publicKeyPath = this.filePath(PUBLIC_KEY_FILE);
    const previousPublicKeyPath = this.filePath(PREVIOUS_PUBLIC_KEY_FILE);
    const replaced =
      (await this.hasContent(privateKeyPath)) ||
      (await this.hasContent(publicKeyPath));

    if (rotate) {
      if (!(await this.hasContent(publicKeyPath))) {
        throw new OauthKeysRotationError(
          'There is no key pair to rotate. Run oauth:generate-keys without --rotate.',
        );
      }
      // The app refuses a previous key it would not accept as the current one
      if (rsaBits(await fsPromises.readFile(publicKeyPath)) < MIN_RSA_BITS) {
        throw new OauthKeysRotationError(
          `The current key is smaller than ${MIN_RSA_BITS} bits and cannot be kept for verification. Replace it with --force (every issued token stops working).`,
        );
      }
      if (await this.hasContent(previousPublicKeyPath)) {
        throw new OauthKeysRotationError(
          'A previous public key is still kept from the last rotation. Run oauth:keys:drop-previous first (tokens it signed stop working).',
        );
      }
    } else if (replaced && !force) {
      throw new OauthKeysExistError();
    }

    const { publicKey, privateKey } = await this.createKeyPair();

    if (rotate) {
      await fsPromises.copyFile(publicKeyPath, previousPublicKeyPath);
    }
    // Keys are never logged; the private key is readable by the owner only
    await fsPromises.writeFile(privateKeyPath, privateKey, { mode: 0o600 });
    await fsPromises.chmod(privateKeyPath, 0o600);
    await fsPromises.writeFile(publicKeyPath, publicKey, { mode: 0o644 });

    return {
      privateKeyPath,
      publicKeyPath,
      replaced,
      previousPublicKeyPath: rotate ? previousPublicKeyPath : null,
    };
  }

  public createKeyPair(): Promise<{ publicKey: string; privateKey: string }> {
    return generateRsaKeyPair('rsa', {
      modulusLength: MIN_RSA_BITS,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      // Unencrypted PKCS#8: protected by file permissions (an empty passphrase adds nothing)
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
  }

  public filePath(fileName: string): string {
    return join(process.cwd(), 'storage', fileName);
  }

  private async hasContent(filePath: string): Promise<boolean> {
    try {
      return (await fsPromises.readFile(filePath, 'utf8')).trim().length > 0;
    } catch {
      return false;
    }
  }
}
