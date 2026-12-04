import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { listMigrationFiles } from '../../src/cli-commands/services/migrator-factory/migrator-factory.service.js';

const run = promisify(execFile);
const root = join(import.meta.dirname, '../..');

interface CommandResult {
  code: number;
  output: string;
}

/**
 * The database commands as a developer runs them (`npm run app:command`), each in its own
 * process, on a scratch database created and dropped by the commands under test
 */
describe('Database commands (e2e)', () => {
  const database = `cli_commands_${process.pid}`;
  const total = listMigrationFiles(
    join(root, 'src/databases/migrations'),
  ).length;

  const command = async (...args: string[]): Promise<CommandResult> => {
    try {
      const { stdout, stderr } = await run(
        process.execPath,
        ['--import', './scripts/register-ts.mjs', 'src/cli.ts', ...args],
        {
          cwd: root,
          env: { ...process.env, DB_NAME: database, DB_DEBUG: 'false' },
        },
      );
      return { code: 0, output: stdout + stderr };
    } catch (error) {
      const failed = error as {
        code?: number;
        stdout?: string;
        stderr?: string;
      };
      return {
        code: failed.code ?? 1,
        output: (failed.stdout ?? '') + (failed.stderr ?? ''),
      };
    }
  };
  const status = async () => {
    const { code, output } = await command('migration:status');
    expect(code).toEqual(0);
    return output.split('\n').find((line) => /^\d+ up, \d+ pending/.test(line));
  };

  afterAll(async () => {
    await command('database:drop');
  });

  it('creates, migrates, checks, rolls back, refreshes and drops a database', async () => {
    expect(await command('database:create')).toEqual(
      expect.objectContaining({
        code: 0,
        output: expect.stringContaining(`Database ${database} created`),
      }),
    );
    expect((await command('database:create')).output).toContain(
      `Database ${database} already exists`,
    );

    expect(await status()).toEqual(`0 up, ${total} pending`);
    expect((await command('migration:run')).code).toEqual(0);
    expect(await status()).toEqual(`${total} up, 0 pending`);
    expect((await command('migration:check')).code).toEqual(0);

    expect((await command('migration:rollback', '--till', '2')).code).toEqual(
      0,
    );
    expect(await status()).toEqual(`${total - 2} up, 2 pending`);
    expect((await command('migration:check')).code).toEqual(1);

    expect((await command('migration:refresh')).code).toEqual(0);
    expect(await status()).toEqual(`${total} up, 0 pending`);
    expect((await command('migration:check')).code).toEqual(0);

    expect((await command('database:drop')).output).toContain(
      `Database ${database} dropped`,
    );
    expect((await command('migration:status')).code).toEqual(1);
  }, 120_000);
});
