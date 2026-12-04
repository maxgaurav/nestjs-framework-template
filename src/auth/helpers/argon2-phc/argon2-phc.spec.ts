import { argon2Sync, randomBytes } from 'node:crypto';
import {
  decodeArgon2Phc,
  encodeArgon2Phc,
  isWeakerThan,
} from './argon2-phc.js';

describe('argon2 PHC strings', () => {
  const parameters = { memoryKiB: 65536, passes: 3, parallelism: 4 };

  it('round-trips', () => {
    const value = {
      ...parameters,
      salt: randomBytes(16),
      hash: randomBytes(32),
    };
    const phc = encodeArgon2Phc(value);

    expect(phc).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$[^$=]+\$[^$=]+$/);
    expect(decodeArgon2Phc(phc)).toEqual(value);
  });

  // RFC 9106 §5.3 test vector parameters are not a PHC string; check against node:crypto instead
  it('decodes to the parameters that reproduce the hash', () => {
    const salt = Buffer.from('somesaltsomesalt');
    const hash = argon2Sync('argon2id', {
      message: 'password',
      nonce: salt,
      memory: 1024,
      passes: 2,
      parallelism: 1,
      tagLength: 32,
    });
    const decoded = decodeArgon2Phc(
      encodeArgon2Phc({
        memoryKiB: 1024,
        passes: 2,
        parallelism: 1,
        salt,
        hash,
      }),
    )!;

    expect(
      argon2Sync('argon2id', {
        message: 'password',
        nonce: decoded.salt,
        memory: decoded.memoryKiB,
        passes: decoded.passes,
        parallelism: decoded.parallelism,
        tagLength: decoded.hash.length,
      }),
    ).toEqual(hash);
  });

  it.each([
    '$2b$10$abcdefghijklmnopqrstuuJ8n0Zq0u3mF0rN5o1jD8mY8b2Pp5Q6e',
    '$argon2i$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaA',
    '$argon2id$v=16$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaA',
    '$argon2id$v=19$m=65536,t=3$c29tZXNhbHQ$aGFzaA',
    '',
  ])('refuses %j', (value) => {
    expect(decodeArgon2Phc(value)).toBeNull();
  });

  it('compares parameters', () => {
    expect(isWeakerThan(parameters, parameters)).toBe(false);
    expect(isWeakerThan({ ...parameters, memoryKiB: 19456 }, parameters)).toBe(
      true,
    );
    expect(isWeakerThan({ ...parameters, passes: 2 }, parameters)).toBe(true);
    expect(isWeakerThan({ ...parameters, passes: 4 }, parameters)).toBe(false);
  });
});
