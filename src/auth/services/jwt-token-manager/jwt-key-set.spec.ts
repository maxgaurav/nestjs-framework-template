import { createHmac, generateKeyPairSync } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import jwt from 'jsonwebtoken';
import {
  JwtKeyTooSmallError,
  jwtOptionsForKeys,
  keyId,
} from './jwt-key-set.js';
import { createPublicKey } from 'node:crypto';

const rsaPair = (modulusLength: number) =>
  generateKeyPairSync('rsa', {
    modulusLength,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

describe('jwtOptionsForKeys', () => {
  // 4096-bit keys take about a second each: generate them once
  const old = rsaPair(4096);
  const current = rsaPair(4096);
  const service = (keys: Parameters<typeof jwtOptionsForKeys>[0]) =>
    new JwtService(jwtOptionsForKeys(keys));
  const header = (token: string) =>
    jwt.decode(token, { complete: true })?.header;

  it('signs RS512 with the RFC 7638 thumbprint of the current key as kid', async () => {
    const token = await service(current).signAsync({ sub: 'user' });

    expect(header(token)).toMatchObject({
      alg: 'RS512',
      kid: keyId(createPublicKey(current.publicKey)),
    });
    expect(await service(current).verifyAsync(token)).toMatchObject({
      sub: 'user',
    });
  });

  it('keeps verifying tokens of the previous key after a rotation, until it is dropped', async () => {
    const token = await service(old).signAsync({ sub: 'user' });
    const rotated = service({ ...current, previousPublicKey: old.publicKey });

    expect(await rotated.verifyAsync(token)).toMatchObject({ sub: 'user' });
    await expect(service(current).verifyAsync(token)).rejects.toThrow();
  });

  it('signs with the new key after a rotation', async () => {
    const rotated = service({ ...current, previousPublicKey: old.publicKey });
    const token = await rotated.signAsync({ sub: 'user' });

    expect(header(token)?.kid).toEqual(
      keyId(createPublicKey(current.publicKey)),
    );
    await expect(service(old).verifyAsync(token)).rejects.toThrow();
  });

  describe('refuses tokens that are not RS512 from one of the keys', () => {
    const encode = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const body = encode({ sub: 'user' });

    it('alg none', async () => {
      const token = `${encode({ alg: 'none', typ: 'JWT' })}.${body}.`;
      await expect(service(current).verifyAsync(token)).rejects.toThrow();
    });

    it('HS256 signed with the public key as the secret', async () => {
      const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${body}`;
      const token = `${unsigned}.${createHmac('sha256', current.publicKey).update(unsigned).digest('base64url')}`;
      await expect(service(current).verifyAsync(token)).rejects.toThrow();
    });

    it('RS256 signed with the current key', async () => {
      const token = jwt.sign({ sub: 'user' }, current.privateKey, {
        algorithm: 'RS256',
        keyid: keyId(createPublicKey(current.publicKey)),
      });
      await expect(service(current).verifyAsync(token)).rejects.toThrow();
    });

    it("a token naming the previous key's kid but signed with another key", async () => {
      const stranger = rsaPair(4096);
      const token = jwt.sign({ sub: 'user' }, stranger.privateKey, {
        algorithm: 'RS512',
        keyid: keyId(createPublicKey(old.publicKey)),
      });
      await expect(
        service({ ...current, previousPublicKey: old.publicKey }).verifyAsync(
          token,
        ),
      ).rejects.toThrow();
    });
  });

  it.each([
    ['public key', { publicKey: 'small' }],
    ['previous public key', { previousPublicKey: 'small' }],
  ])('refuses a %s smaller than 4096 bits', (name, which) => {
    const small = rsaPair(2048).publicKey;
    const keys = {
      ...current,
      ...Object.fromEntries(Object.keys(which).map((key) => [key, small])),
    };
    expect(() => jwtOptionsForKeys(keys)).toThrow(JwtKeyTooSmallError);
    expect(() => jwtOptionsForKeys(keys)).toThrow(name);
  });
});
