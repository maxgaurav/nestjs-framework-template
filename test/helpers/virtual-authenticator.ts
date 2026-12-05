import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
  type KeyObject,
} from 'node:crypto';

type Cbor = number | string | Buffer | Cbor[] | Map<Cbor, Cbor>;

const head = (major: number, length: number): Buffer => {
  if (length < 24) {
    return Buffer.from([(major << 5) | length]);
  }
  if (length < 0x100) {
    return Buffer.from([(major << 5) | 24, length]);
  }
  const out = Buffer.alloc(3);
  out[0] = (major << 5) | 25;
  out.writeUInt16BE(length, 1);
  return out;
};

/** The CBOR subset WebAuthn attestation objects and COSE keys use */
const cbor = (value: Cbor): Buffer => {
  if (typeof value === 'number') {
    return value >= 0 ? head(0, value) : head(1, -1 - value);
  }
  if (typeof value === 'string') {
    const bytes = Buffer.from(value, 'utf8');
    return Buffer.concat([head(3, bytes.length), bytes]);
  }
  if (Buffer.isBuffer(value)) {
    return Buffer.concat([head(2, value.length), value]);
  }
  if (Array.isArray(value)) {
    return Buffer.concat([head(4, value.length), ...value.map(cbor)]);
  }
  return Buffer.concat([
    head(5, value.size),
    ...[...value].flatMap(([key, item]) => [cbor(key), cbor(item)]),
  ]);
};

const b64url = (value: Buffer | string) =>
  Buffer.from(value).toString('base64url');

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_AT = 0x40;

interface Credential {
  id: Buffer;
  key: KeyObject;
  userHandle: string;
  counter: number;
}

/**
 * A software passkey for tests: ES256, attestation `none`, user verification on. Answers what
 * `navigator.credentials.create()` and `.get()` would, as the JSON the server expects.
 */
export class VirtualAuthenticator {
  private readonly credentials: Credential[] = [];

  constructor(
    private readonly origin: string,
    private readonly rpId = new URL(origin).hostname,
    private readonly userVerified = true,
  ) {}

  private authData(flags: number, counter: number, extra = Buffer.alloc(0)) {
    const rpIdHash = createHash('sha256').update(this.rpId).digest();
    const counterBytes = Buffer.alloc(4);
    counterBytes.writeUInt32BE(counter);
    const uv = this.userVerified ? FLAG_UV : 0;
    return Buffer.concat([
      rpIdHash,
      Buffer.from([flags | FLAG_UP | uv]),
      counterBytes,
      extra,
    ]);
  }

  private clientData(type: string, challenge: string) {
    return Buffer.from(
      JSON.stringify({ type, challenge, origin: this.origin }),
      'utf8',
    );
  }

  /** `navigator.credentials.create()` for the server's registration options */
  create(options: { challenge: string; user: { id: string } }) {
    const { publicKey, privateKey } = generateKeyPairSync('ec', {
      namedCurve: 'P-256',
    });
    const jwk = publicKey.export({ format: 'jwk' });
    const id = randomBytes(16);
    const cose = cbor(
      new Map<Cbor, Cbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x ?? '', 'base64url')],
        [-3, Buffer.from(jwk.y ?? '', 'base64url')],
      ]),
    );
    const idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(id.length);
    const authData = this.authData(
      FLAG_AT,
      0,
      Buffer.concat([Buffer.alloc(16), idLength, id, cose]),
    );
    this.credentials.push({
      id,
      key: privateKey,
      userHandle: options.user.id,
      counter: 0,
    });
    return {
      id: b64url(id),
      rawId: b64url(id),
      type: 'public-key' as const,
      response: {
        clientDataJSON: b64url(
          this.clientData('webauthn.create', options.challenge),
        ),
        attestationObject: b64url(
          cbor(
            new Map<Cbor, Cbor>([
              ['fmt', 'none'],
              ['attStmt', new Map()],
              ['authData', authData],
            ]),
          ),
        ),
        transports: ['internal'],
      },
    };
  }

  /** `navigator.credentials.get()` for the server's authentication options, with the newest passkey */
  get(options: { challenge: string }) {
    const credential = this.credentials.at(-1);
    if (!credential) {
      throw new Error('No passkey registered on this authenticator');
    }
    const clientData = this.clientData('webauthn.get', options.challenge);
    const authData = this.authData(0, credential.counter);
    const signature = sign(
      'sha256',
      Buffer.concat([
        authData,
        createHash('sha256').update(clientData).digest(),
      ]),
      credential.key,
    );
    return {
      id: b64url(credential.id),
      rawId: b64url(credential.id),
      type: 'public-key' as const,
      response: {
        clientDataJSON: b64url(clientData),
        authenticatorData: b64url(authData),
        signature: b64url(signature),
        userHandle: credential.userHandle,
      },
    };
  }
}
