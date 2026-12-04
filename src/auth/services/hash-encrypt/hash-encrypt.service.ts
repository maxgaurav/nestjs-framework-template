import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { hash, compare } from 'bcrypt';
import {
  createCipheriv,
  scrypt,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'crypto';
import { ConfigService } from '@nestjs/config';
import { promisify } from 'util';
import { Buffer } from 'buffer';
import { SystemConfig } from '../../../environment/environment-types.interface.js';

const VERSION = 'v2';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** What is encrypted: the value, and when it stops being accepted (ms since epoch) */
interface Envelope {
  d: string;
  exp?: number;
}

export interface EncryptOptions {
  /** Refuse the value this long after it was encrypted */
  ttlMs?: number;
}

/**
 * Derives the AES-256-GCM key from APP_SECRET (HKDF-SHA-512). Exported for its unit test: one
 * secret always gives the same key, so values survive restarts.
 */
export const deriveEncryptionKey = (secret: string): Buffer =>
  Buffer.from(
    hkdfSync(
      'sha512',
      secret,
      'nestjs-template:hash-encrypt',
      'hash-encrypt:v2',
      32,
    ),
  );

@Injectable()
export class HashEncryptService implements OnApplicationBootstrap {
  protected saltRounds = 10;

  // All assigned in onApplicationBootstrap (configureConfig), before any request is served
  private key!: Buffer;

  private legacyIv!: Buffer;

  private legacyKey!: Buffer;

  constructor(private configService: ConfigService) {}

  public async onApplicationBootstrap(): Promise<void> {
    await this.configureConfig();
  }

  /**
   * Compares value and hash and returns true if match
   * @param value
   * @param hash
   */
  public async checkHash(value: string, hash: string): Promise<boolean> {
    return compare(value, hash);
  }

  /**
   * Returns hashed equivalent
   * @param value
   */
  public async createHash(value: string): Promise<string> {
    return hash(value, this.saltRounds);
  }

  /**
   * Encrypts with AES-256-GCM: a random 96-bit IV per value and a 128-bit tag, so a changed
   * value never decrypts. Output: `v2.<base64url(iv | tag | ciphertext)>`.
   * @param value
   * @param options `ttlMs`: `decrypt` refuses the value after that long
   */
  public encrypt(value: string, options: EncryptOptions = {}): Promise<string> {
    const envelope: Envelope =
      options.ttlMs === undefined
        ? { d: value }
        : { d: value, exp: Date.now() + options.ttlMs };
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv, {
      authTagLength: TAG_BYTES,
    });
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(envelope), 'utf8'),
      cipher.final(),
    ]);
    const payload = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    return Promise.resolve(`${VERSION}.${payload.toString('base64url')}`);
  }

  /**
   * Decrypts a value from `encrypt`. Rejects anything else: another format, a changed or
   * truncated value (the tag does not match), or an expired one.
   * @param token
   */
  public decrypt(token: string): Promise<string> {
    try {
      const [version, encoded, extra] = token.split('.');
      if (version !== VERSION || encoded === undefined || extra !== undefined) {
        throw new Error('Not an encrypted value');
      }
      const payload = Buffer.from(encoded, 'base64url');
      if (payload.length <= IV_BYTES + TAG_BYTES) {
        throw new Error('Not an encrypted value');
      }
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key,
        payload.subarray(0, IV_BYTES),
        { authTagLength: TAG_BYTES },
      );
      decipher.setAuthTag(payload.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      const plaintext = Buffer.concat([
        decipher.update(payload.subarray(IV_BYTES + TAG_BYTES)),
        decipher.final(),
      ]).toString('utf8');
      const envelope = JSON.parse(plaintext) as Envelope;
      if (envelope.exp !== undefined && Date.now() > envelope.exp) {
        throw new Error('Encrypted value expired');
      }
      return Promise.resolve(envelope.d);
    } catch (error) {
      return Promise.reject(
        error instanceof Error ? error : new Error('Decryption failed'),
      );
    }
  }

  /**
   * Decrypts a value from the old `encrypt` (AES-256-CTR, fixed IV from APP_ENCRYPT_HEX_KEY,
   * no integrity check), so projects that stored such values can re-encrypt them with
   * `encrypt`. The template never calls it.
   * @deprecated Re-encrypt stored values, then remove this method and APP_ENCRYPT_HEX_KEY.
   * @param token hex
   */
  public decryptLegacyCtr(token: string): Promise<string> {
    const decipher = createDecipheriv(
      'aes-256-ctr',
      this.legacyKey,
      this.legacyIv,
    );
    let decryptData = decipher.update(token, 'hex', 'utf8');
    decryptData += decipher.final('utf8');
    return Promise.resolve(decryptData);
  }

  /**
   * Configure various buffer keys
   */
  public async configureConfig(): Promise<void> {
    const { secret, encryptHexKey } =
      this.configService.getOrThrow<SystemConfig>('system');
    this.key = deriveEncryptionKey(secret);
    // Only for decryptLegacyCtr
    this.legacyIv = Buffer.from(encryptHexKey);
    this.legacyKey = (await promisify(scrypt)(secret, 'salt', 32)) as Buffer;
  }
}
