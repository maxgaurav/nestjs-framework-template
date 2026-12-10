import {
  createPublicKey,
  createPrivateKey,
  generateKeyPairSync,
} from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GenerateOauthKeysService,
  OauthKeysExistError,
  OauthKeysRotationError,
} from './generate-oauth-keys.service.js';
import { DropPreviousKeyService } from '../drop-previous-key/drop-previous-key.service.js';
import { existsSync } from 'node:fs';

describe('GenerateOauthKeysService', () => {
  const service = new GenerateOauthKeysService();
  let dir: string;
  /**
   * Two real 4096-bit pairs, made once and handed out in turn: rotation reads the key size, and
   * consecutive keys must differ. A fresh 4096-bit pair per call (about ten in this file) takes
   * seconds of CPU on a CI runner and starved other test files into timeouts.
   */
  let fixturePairs: { publicKey: string; privateKey: string }[];
  let calls = 0;

  beforeAll(async () => {
    fixturePairs = await Promise.all([
      service.createKeyPair(),
      service.createKeyPair(),
    ]);
  }, 60_000);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'oauth-keys-'));
    vi.spyOn(service, 'filePath').mockImplementation((file) => join(dir, file));
    vi.spyOn(service, 'createKeyPair').mockImplementation(() => {
      const pair = fixturePairs[calls++ % fixturePairs.length];
      if (!pair) {
        throw new Error('fixture key pairs are not ready');
      }
      return Promise.resolve(pair);
    });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes a usable RSA key pair, private key readable by the owner only', async () => {
    // The one real generation in this file
    vi.mocked(service.createKeyPair).mockRestore();

    const result = await service.generateKeys();

    expect(result.replaced).toBe(false);
    const privateKey = createPrivateKey(readFileSync(result.privateKeyPath));
    const publicKey = createPublicKey(readFileSync(result.publicKeyPath));
    expect(privateKey.asymmetricKeyType).toEqual('rsa');
    expect(publicKey.asymmetricKeyDetails?.modulusLength).toEqual(4096);
    expect(statSync(result.privateKeyPath).mode & 0o777).toEqual(0o600);
  });

  it('fills empty key files without --force', async () => {
    writeFileSync(join(dir, 'private-key.pem'), '');
    writeFileSync(join(dir, 'public-key.pem'), '');

    await expect(service.generateKeys()).resolves.toEqual(
      expect.objectContaining({ replaced: false }),
    );
  });

  it('refuses to replace existing keys without force', async () => {
    await service.generateKeys();
    const before = readFileSync(join(dir, 'private-key.pem'), 'utf8');

    await expect(service.generateKeys()).rejects.toBeInstanceOf(
      OauthKeysExistError,
    );
    expect(readFileSync(join(dir, 'private-key.pem'), 'utf8')).toEqual(before);
  });

  it('replaces existing keys with force', async () => {
    await service.generateKeys();
    const before = readFileSync(join(dir, 'private-key.pem'), 'utf8');

    const result = await service.generateKeys({ force: true });

    expect(result.replaced).toBe(true);
    expect(readFileSync(join(dir, 'private-key.pem'), 'utf8')).not.toEqual(
      before,
    );
  });

  describe('rotation', () => {
    const read = (file: string) => readFileSync(join(dir, file), 'utf8');
    const dropper = new DropPreviousKeyService();

    beforeEach(() => {
      vi.spyOn(dropper, 'filePath').mockImplementation((file) =>
        join(dir, file),
      );
    });

    it('keeps the replaced public key as the previous one', async () => {
      await service.generateKeys();
      const before = read('public-key.pem');

      const result = await service.generateKeys({ rotate: true });

      expect(result.previousPublicKeyPath).toEqual(
        join(dir, 'previous-public-key.pem'),
      );
      expect(read('previous-public-key.pem')).toEqual(before);
      expect(read('public-key.pem')).not.toEqual(before);
    });

    it('refuses to rotate twice before the previous key is dropped, then allows it', async () => {
      await service.generateKeys();
      await service.generateKeys({ rotate: true });
      const kept = read('previous-public-key.pem');

      await expect(service.generateKeys({ rotate: true })).rejects.toThrow(
        /oauth:keys:drop-previous/,
      );
      expect(read('previous-public-key.pem')).toEqual(kept);

      expect(await dropper.dropPreviousKey()).toEqual(
        join(dir, 'previous-public-key.pem'),
      );
      expect(existsSync(join(dir, 'previous-public-key.pem'))).toBe(false);
      await expect(service.generateKeys({ rotate: true })).resolves.toEqual(
        expect.objectContaining({ replaced: true }),
      );
    });

    it('has nothing to rotate or drop without keys', async () => {
      await expect(
        service.generateKeys({ rotate: true }),
      ).rejects.toBeInstanceOf(OauthKeysRotationError);
      expect(await dropper.dropPreviousKey()).toBeNull();
    });

    it('refuses to keep a key smaller than 4096 bits', async () => {
      const { publicKey, privateKey } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });
      writeFileSync(join(dir, 'private-key.pem'), privateKey);
      writeFileSync(join(dir, 'public-key.pem'), publicKey);

      await expect(service.generateKeys({ rotate: true })).rejects.toThrow(
        /--force/,
      );
      expect(existsSync(join(dir, 'previous-public-key.pem'))).toBe(false);
    });

    it('refuses --force with --rotate', async () => {
      await expect(
        service.generateKeys({ force: true, rotate: true }),
      ).rejects.toBeInstanceOf(OauthKeysRotationError);
    });
  });
});
