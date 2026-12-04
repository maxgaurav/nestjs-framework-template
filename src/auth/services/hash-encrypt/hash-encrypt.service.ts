import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { compare as compareBcrypt } from 'bcrypt';
import {
  argon2,
  createCipheriv,
  scrypt,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import { ConfigService } from '@nestjs/config';
import { promisify } from 'util';
import { Buffer } from 'buffer';
import {
  PasswordHashingConfig,
  SystemConfig,
} from '../../../environment/environment-types.interface.js';
import {
  type Argon2Parameters,
  decodeArgon2Phc,
  encodeArgon2Phc,
  isWeakerThan,
} from '../../helpers/argon2-phc/argon2-phc.js';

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

const argon2Async = promisify(argon2);
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const BCRYPT = /^\$2[aby]\$\d{2}\$/;

/** At most `limit` tasks at once; the rest wait in order */
export class ConcurrencyLimit {
  private active = 0;

  private readonly waiting: Array<() => void> = [];

  constructor(private readonly limit: number) {}

  public async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      // The finishing task hands its slot over: `active` stays the same
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active++;
    }
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) {
        next();
      } else {
        this.active--;
      }
    }
  }
}

@Injectable()
export class HashEncryptService implements OnApplicationBootstrap {
  // All assigned in onApplicationBootstrap (configureConfig), before any request is served
  private argon2Parameters!: Argon2Parameters;

  private hashing!: ConcurrencyLimit;

  private key!: Buffer;

  private legacyIv!: Buffer;

  private legacyKey!: Buffer;

  constructor(private configService: ConfigService) {}

  public async onApplicationBootstrap(): Promise<void> {
    await this.configureConfig();
  }

  /**
   * Whether `value` matches `hash`: an argon2id PHC string, or a bcrypt hash from before argon2
   * (`$2a$` / `$2b$` / `$2y$`). Anything else never matches.
   * @param value
   * @param hash
   */
  public async checkHash(value: string, hash: string): Promise<boolean> {
    const argon = decodeArgon2Phc(hash);
    if (argon) {
      const computed = await this.argon2id(
        value,
        argon.salt,
        argon,
        argon.hash.length,
      );
      return (
        computed.length === argon.hash.length &&
        timingSafeEqual(computed, argon.hash)
      );
    }
    if (BCRYPT.test(hash)) {
      return this.hashing.run(() => compareBcrypt(value, hash));
    }
    return false;
  }

  /**
   * Hashes a password with argon2id and the configured parameters; returns the PHC string
   * @param value
   */
  public async createHash(value: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const hash = await this.argon2id(
      value,
      salt,
      this.argon2Parameters,
      HASH_BYTES,
    );
    return encodeArgon2Phc({ ...this.argon2Parameters, salt, hash });
  }

  /**
   * Whether a stored hash should be replaced on the next successful sign-in: bcrypt, or argon2id
   * weaker than the configured parameters
   * @param hash
   */
  public needsRehash(hash: string): boolean {
    const argon = decodeArgon2Phc(hash);
    return argon === null || isWeakerThan(argon, this.argon2Parameters);
  }

  /** argon2id, at most `maxConcurrent` at once (each takes `memoryKiB` of memory) */
  private argon2id(
    message: string,
    salt: Buffer,
    { memoryKiB, passes, parallelism }: Argon2Parameters,
    tagLength: number,
  ): Promise<Buffer> {
    return this.hashing.run(() =>
      argon2Async('argon2id', {
        message,
        nonce: salt,
        memory: memoryKiB,
        passes,
        parallelism,
        tagLength,
      }),
    );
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

    const { maxConcurrent, ...argon2Parameters } =
      this.configService.getOrThrow<PasswordHashingConfig>('passwordHashing');
    this.argon2Parameters = argon2Parameters;
    this.hashing = new ConcurrencyLimit(maxConcurrent);
  }
}
