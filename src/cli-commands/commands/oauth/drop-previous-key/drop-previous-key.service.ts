import { Injectable } from '@nestjs/common';
import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { PREVIOUS_PUBLIC_KEY_FILE } from '../generate-private-keys/generate-oauth-keys.service.js';

/** Deletes the public key kept by `oauth:generate-keys --rotate`. Pure file work. */
@Injectable()
export class DropPreviousKeyService {
  /** Returns the deleted file, or `null` when there was none */
  public async dropPreviousKey(): Promise<string | null> {
    const path = this.filePath(PREVIOUS_PUBLIC_KEY_FILE);
    try {
      await fsPromises.unlink(path);
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  public filePath(fileName: string): string {
    return join(process.cwd(), 'storage', fileName);
  }
}
