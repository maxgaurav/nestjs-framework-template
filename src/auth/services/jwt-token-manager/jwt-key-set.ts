import { createHash, createPublicKey, type KeyObject } from 'node:crypto';
import { JwtSecretRequestType, type JwtModuleOptions } from '@nestjs/jwt';
import jwt from 'jsonwebtoken';

/** Every bearer token is signed and verified with this algorithm, and only this one */
export const JWT_ALGORITHM = 'RS512';

/** Smallest RSA modulus the app boots with */
export const MIN_RSA_BITS = 4096;

export interface JwtKeySet {
  /** Signs every new token */
  privateKey: string | Buffer;
  /** Verifies tokens signed with `privateKey` */
  publicKey: string | Buffer;
  /**
   * The public key of the pair replaced by `oauth:generate-keys --rotate`: tokens it signed keep
   * working until `oauth:keys:drop-previous`
   */
  previousPublicKey?: string | Buffer | null;
}

export class JwtKeyTooSmallError extends Error {
  constructor(name: string, bits: number, fix: string) {
    super(
      `The JWT ${name} is ${bits}-bit RSA; at least ${MIN_RSA_BITS} bits are required. ${fix}`,
    );
  }
}

const FIX_CURRENT =
  'Generate a new pair with: npm run app:command -- oauth:generate-keys --force (every issued token stops working)';
const FIX_PREVIOUS =
  'Remove it with: npm run app:command -- oauth:keys:drop-previous (tokens it signed stop working)';

/** Bits of an RSA public key; 0 for any other key type */
export const rsaBits = (pem: string | Buffer): number => {
  const key = createPublicKey(pem);
  return key.asymmetricKeyType === 'rsa'
    ? (key.asymmetricKeyDetails?.modulusLength ?? 0)
    : 0;
};

const rsaPublicKey = (
  name: string,
  pem: string | Buffer,
  fix: string,
): KeyObject => {
  const bits = rsaBits(pem);
  if (bits < MIN_RSA_BITS) {
    throw new JwtKeyTooSmallError(name, bits, fix);
  }
  return createPublicKey(pem);
};

/** RFC 7638 JWK thumbprint (SHA-256, base64url): the `kid` of tokens signed with the pair */
export const keyId = (publicKey: KeyObject): string => {
  const { e, n } = publicKey.export({ format: 'jwk' });
  return createHash('sha256')
    .update(JSON.stringify({ e, kty: 'RSA', n }))
    .digest('base64url');
};

const headerKeyId = (token: unknown): string | undefined => {
  if (typeof token !== 'string') {
    return undefined;
  }
  const decoded = jwt.decode(token, { complete: true });
  return typeof decoded?.header.kid === 'string'
    ? decoded.header.kid
    : undefined;
};

/**
 * `@nestjs/jwt` options for a key set: sign with RS512 and the current key's `kid`; verify RS512
 * only (never `none`, never HMAC), with the previous public key when the token names it and the
 * current one otherwise. Throws when a key is not RSA of at least MIN_RSA_BITS.
 */
export const jwtOptionsForKeys = ({
  privateKey,
  publicKey,
  previousPublicKey,
}: JwtKeySet): JwtModuleOptions => {
  const current = rsaPublicKey('public key', publicKey, FIX_CURRENT);
  const previous = previousPublicKey
    ? rsaPublicKey('previous public key', previousPublicKey, FIX_PREVIOUS)
    : null;
  const previousId = previous ? keyId(previous) : null;

  return {
    signOptions: { algorithm: JWT_ALGORITHM, keyid: keyId(current) },
    verifyOptions: { algorithms: [JWT_ALGORITHM] },
    secretOrKeyProvider: (requestType, token) => {
      if (requestType === JwtSecretRequestType.SIGN) {
        return privateKey;
      }
      return previous && headerKeyId(token) === previousId
        ? previous.export({ type: 'spki', format: 'pem' })
        : current.export({ type: 'spki', format: 'pem' });
    },
  };
};
