import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConnectionNames } from '../../../databases/connection-names.js';
import { DatabaseConnectionConfig } from '../../../environment/environment-types.interface.js';

/** `20261205143000` (local time): orders migrations by when they were created */
export const migrationTimestamp = (date: Date): string =>
  [
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  ]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
    .join('');

/**
 * File and class name of a new migration: `<timestamp>-<Name>.ts` exporting
 * `Migration<timestamp><Name>`
 */
export const migrationNames = (
  name: string,
  date: Date,
): { fileName: string; className: string } => {
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) {
    throw new Error(
      `Invalid migration name "${name}": use letters, digits, "-" and "_", starting with a letter`,
    );
  }
  const timestamp = migrationTimestamp(date);
  const pascal = name
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return {
    fileName: `${timestamp}-${name}.ts`,
    className: `Migration${timestamp}${pascal}`,
  };
};

@Injectable()
export class MakeMigrationService {
  constructor(
    private logger: Logger,
    private config: ConfigService,
  ) {}

  /**
   * Writes an empty migration to fill in by hand; returns its path
   */
  public generateStub(name: string, date = new Date()): string {
    const { fileName, className } = migrationNames(name, date);
    // Read from src: the build does not copy the stub to dist/
    const stub = readFileSync(
      join(
        process.cwd(),
        'src',
        'cli-commands',
        'commands',
        'make-migration',
        'migration.stub',
      ),
      'utf-8',
    ).replace('__CLASS_NAME__', className);
    // Always TypeScript sources, even when the CLI runs from a built dist/cli.js
    const path = join(
      this.config.getOrThrow<Record<ConnectionNames, DatabaseConnectionConfig>>(
        'databases',
      )[ConnectionNames.DefaultConnection].migrationSourceDirectory,
      fileName,
    );
    writeFileSync(path, stub, { flag: 'wx' });
    this.logger.log(`Created ${path}`, 'Migrator');
    return path;
  }
}
