import { Injectable } from '@nestjs/common';
import { JwtModuleOptions, JwtOptionsFactory } from '@nestjs/jwt';
import { promises as fsPromises } from 'fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { jwtOptionsForKeys } from './jwt-key-set.js';

export class JwtKeysMissingError extends Error {
  constructor(file: string) {
    super(
      `JWT key ${file} is missing or empty. Generate the key pair with: npm run app:command -- oauth:generate-keys`,
    );
  }
}

/**
 * Bearer tokens are RS512 with a `kid`: signed with storage/private-key.pem, verified with
 * storage/public-key.pem, or storage/previous-public-key.pem (kept by `oauth:generate-keys
 * --rotate`) for tokens that name it. Only RS512 is accepted on verification. Missing, empty or
 * smaller than 4096-bit keys stop the app at boot (`jwtOptionsForKeys`).
 */
@Injectable()
export class JwtTokenManagerService implements JwtOptionsFactory {
  async createJwtOptions(): Promise<JwtModuleOptions> {
    return jwtOptionsForKeys({
      publicKey: await this.publicKey(),
      privateKey: await this.privateKey(),
      previousPublicKey: await this.previousPublicKey(),
    });
  }

  /**
   * Returns key path for the file
   * @param fileName
   */
  public keyPath(fileName: string): string {
    return join(cwd(), 'storage', fileName);
  }

  /**
   * Reads a key file; fails with a clear message when it is missing or empty
   */
  public async readKey(fileName: string): Promise<Buffer> {
    const content = await this.readOptionalKey(fileName);
    if (content === null) {
      throw new JwtKeysMissingError(this.keyPath(fileName));
    }
    return content;
  }

  public publicKey(): Promise<Buffer> {
    return this.readKey('public-key.pem');
  }

  public privateKey(): Promise<Buffer> {
    return this.readKey('private-key.pem');
  }

  /** Only present between `oauth:generate-keys --rotate` and `oauth:keys:drop-previous` */
  public previousPublicKey(): Promise<Buffer | null> {
    return this.readOptionalKey('previous-public-key.pem');
  }

  private async readOptionalKey(fileName: string): Promise<Buffer | null> {
    try {
      const content = await fsPromises.readFile(this.keyPath(fileName));
      return content.toString('utf8').trim().length > 0 ? content : null;
    } catch {
      return null;
    }
  }
}
