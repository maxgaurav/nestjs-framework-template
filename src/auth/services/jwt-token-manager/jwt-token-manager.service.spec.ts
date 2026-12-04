import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  JwtKeysMissingError,
  JwtTokenManagerService,
} from './jwt-token-manager.service.js';
import { JwtService } from '@nestjs/jwt';
import { jwtOptionsForKeys } from './jwt-key-set.js';

describe('JwtTokenManagerService', () => {
  const service = new JwtTokenManagerService();
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'jwt-keys-'));
    vi.spyOn(service, 'keyPath').mockImplementation((file) => join(dir, file));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  // Generated once: a 4096-bit pair takes about a second
  const pair = (modulusLength: number) =>
    generateKeyPairSync('rsa', {
      modulusLength,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
  const keys = pair(4096);
  const previous = pair(4096);

  const writeKeyPair = () => {
    writeFileSync(join(dir, 'private-key.pem'), keys.privateKey);
    writeFileSync(join(dir, 'public-key.pem'), keys.publicKey);
  };

  it('signs and verifies RS512 only', async () => {
    writeKeyPair();

    const options = await service.createJwtOptions();

    expect(options.signOptions).toEqual({
      algorithm: 'RS512',
      keyid: expect.any(String),
    });
    expect(options.verifyOptions).toEqual({ algorithms: ['RS512'] });
  });

  it('verifies tokens of the previous key while previous-public-key.pem exists', async () => {
    writeKeyPair();
    const oldToken = await new JwtService(
      jwtOptionsForKeys(previous),
    ).signAsync({ sub: 'user' });

    await expect(
      new JwtService(await service.createJwtOptions()).verifyAsync(oldToken),
    ).rejects.toThrow();

    writeFileSync(join(dir, 'previous-public-key.pem'), previous.publicKey);
    expect(
      await new JwtService(await service.createJwtOptions()).verifyAsync(
        oldToken,
      ),
    ).toMatchObject({ sub: 'user' });
  });

  it('refuses to boot with a key smaller than 4096 bits', async () => {
    const small = pair(2048);
    writeFileSync(join(dir, 'private-key.pem'), small.privateKey);
    writeFileSync(join(dir, 'public-key.pem'), small.publicKey);

    await expect(service.createJwtOptions()).rejects.toThrow(
      /at least 4096 bits/,
    );
  });

  // Regression: missing keys used to be created as empty files, so tokens were "signed" with an
  // empty secret
  it('fails clearly when a key file is missing, without creating it', async () => {
    await expect(service.createJwtOptions()).rejects.toBeInstanceOf(
      JwtKeysMissingError,
    );
    await expect(service.privateKey()).rejects.toThrow(/oauth:generate-keys/);
  });

  it('fails clearly when a key file is empty', async () => {
    writeKeyPair();
    writeFileSync(join(dir, 'private-key.pem'), '  \n');

    await expect(service.createJwtOptions()).rejects.toBeInstanceOf(
      JwtKeysMissingError,
    );
  });
});
