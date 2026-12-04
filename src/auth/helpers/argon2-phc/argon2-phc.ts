/** argon2id cost parameters, as stored in the PHC string */
export interface Argon2Parameters {
  /** Memory in KiB (`m`) */
  memoryKiB: number;
  /** Iterations (`t`) */
  passes: number;
  /** Lanes (`p`) */
  parallelism: number;
}

export interface Argon2Hash extends Argon2Parameters {
  salt: Buffer;
  hash: Buffer;
}

const PHC =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const unpadded = (value: Buffer) => value.toString('base64').replace(/=+$/, '');

/**
 * The standard PHC string, as written by the reference implementation and libraries such as
 * `argon2`: `$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>` (unpadded standard base64)
 */
export const encodeArgon2Phc = ({
  memoryKiB,
  passes,
  parallelism,
  salt,
  hash,
}: Argon2Hash): string =>
  `$argon2id$v=19$m=${memoryKiB},t=${passes},p=${parallelism}$${unpadded(salt)}$${unpadded(hash)}`;

/** The parts of an argon2id (v=19) PHC string, or `null` for anything else */
export const decodeArgon2Phc = (phc: string): Argon2Hash | null => {
  const match = PHC.exec(phc);
  if (!match) {
    return null;
  }
  const [, memoryKiB, passes, parallelism, salt, hash] = match;
  return {
    memoryKiB: parseInt(memoryKiB!, 10),
    passes: parseInt(passes!, 10),
    parallelism: parseInt(parallelism!, 10),
    salt: Buffer.from(salt!, 'base64'),
    hash: Buffer.from(hash!, 'base64'),
  };
};

/** Whether a hash made with `stored` is weaker than `wanted` in any parameter */
export const isWeakerThan = (
  stored: Argon2Parameters,
  wanted: Argon2Parameters,
): boolean =>
  stored.memoryKiB < wanted.memoryKiB ||
  stored.passes < wanted.passes ||
  stored.parallelism < wanted.parallelism;
