import { Test, TestingModule } from '@nestjs/testing';
import {
  deriveEncryptionKey,
  HashEncryptService,
} from './hash-encrypt.service.js';
import { createCipheriv, scryptSync } from 'node:crypto';
import { hash as hashBcrypt } from 'bcrypt';
import { ConfigService } from '@nestjs/config';

describe('HashEncryptService', () => {
  let service: HashEncryptService;

  const configService: ConfigService = {
    getOrThrow: (key: string) =>
      ({
        system: { secret: 'app-secret', encryptHexKey: '9a3821cd5152199f' },
        // Cheap argon2id parameters: these tests check behaviour, not cost
        passwordHashing: {
          memoryKiB: 1024,
          passes: 1,
          parallelism: 1,
          maxConcurrent: 2,
        },
      })[key],
  } as any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HashEncryptService,
        {
          provide: ConfigService,
          useValue: configService,
        },
      ],
    }).compile();

    service = module.get<HashEncryptService>(HashEncryptService);
    await service.onApplicationBootstrap();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('hashes with argon2id into a PHC string, with a fresh salt each time', async () => {
    const first = await service.createHash('sample');
    const second = await service.createHash('sample');

    expect(first).toMatch(/^\$argon2id\$v=19\$m=1024,t=1,p=1\$/);
    expect(first).not.toEqual(second);
    expect(await service.checkHash('sample', first)).toBe(true);
    expect(await service.checkHash('other', first)).toBe(false);
  });

  it('still checks bcrypt hashes, and asks for them to be replaced', async () => {
    const bcrypt = await hashBcrypt('sample', 4);

    expect(await service.checkHash('sample', bcrypt)).toBe(true);
    expect(await service.checkHash('other', bcrypt)).toBe(false);
    expect(service.needsRehash(bcrypt)).toBe(true);
  });

  it('asks to replace argon2id hashes weaker than the configured parameters', async () => {
    expect(service.needsRehash(await service.createHash('sample'))).toBe(false);
    expect(
      service.needsRehash(
        '$argon2id$v=19$m=512,t=1,p=1$c29tZXNhbHRzb21lc2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g',
      ),
    ).toBe(true);
  });

  it.each(['', 'plain-text', '$argon2i$v=19$m=1024,t=1,p=1$c2FsdA$aGFzaA'])(
    'never matches the unknown hash %j',
    async (hash) => {
      expect(await service.checkHash('plain-text', hash)).toBe(false);
    },
  );

  describe('AES-256-GCM', () => {
    const secret = 'app-secret';
    const legacyIv = '9a3821cd5152199f';

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Flips one bit of the decoded payload at `offset` */
    const flip = (token: string, offset: number) => {
      const bytes = Buffer.from(token.slice(3), 'base64url');
      bytes[offset] = bytes[offset]! ^ 1;
      return `v2.${bytes.toString('base64url')}`;
    };

    it('round-trips, with a fresh IV every time', async () => {
      const first = await service.encrypt('sample');
      const second = await service.encrypt('sample');

      expect(first).toMatch(/^v2\.[A-Za-z0-9_-]+$/);
      expect(first).not.toEqual(second);
      expect(await service.decrypt(first)).toEqual('sample');
      expect(await service.decrypt(second)).toEqual('sample');
    });

    it.each([
      ['the IV', 0],
      ['the tag', 12],
      ['the ciphertext', 28],
    ])('refuses a value with a bit flipped in %s', async (_, offset) => {
      const token = await service.encrypt('sample');
      await expect(service.decrypt(flip(token, offset))).rejects.toThrow();
    });

    it.each(['', 'v2.', 'v2.AAAA', 'v1.AAAA', 'deadbeef', 'v2.a.b'])(
      'refuses the malformed value %j',
      async (token) => {
        await expect(service.decrypt(token)).rejects.toThrow();
      },
    );

    it('refuses a value after its ttl', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const token = await service.encrypt('sample', { ttlMs: 60_000 });

      vi.advanceTimersByTime(59_000);
      expect(await service.decrypt(token)).toEqual('sample');
      vi.advanceTimersByTime(2_000);
      await expect(service.decrypt(token)).rejects.toThrow('expired');
    });

    it('derives the same key for one secret, and another for another', () => {
      expect(deriveEncryptionKey(secret)).toEqual(deriveEncryptionKey(secret));
      expect(deriveEncryptionKey(secret)).toHaveLength(32);
      expect(deriveEncryptionKey(secret)).not.toEqual(
        deriveEncryptionKey('other-secret'),
      );
    });

    it('still decrypts values from the old AES-CTR encrypt (deprecated)', async () => {
      const key = scryptSync(secret, 'salt', 32);
      const cipher = createCipheriv('aes-256-ctr', key, Buffer.from(legacyIv));
      const legacy =
        cipher.update('sample', 'utf8', 'hex') + cipher.final('hex');

      expect(await service.decryptLegacyCtr(legacy)).toEqual('sample');
      await expect(service.decrypt(legacy)).rejects.toThrow();
    });
  });
});
