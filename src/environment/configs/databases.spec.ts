import { databaseConfig } from './databases.js';
import { ConnectionNames } from '../../databases/connection-names.js';

describe('databaseConfig', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('DB_')) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, {
      DB_HOST: 'primary',
      DB_USERNAME: 'app',
      DB_PASSWORD: 'secret',
      DB_NAME: 'app',
    });
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  const config = () =>
    databaseConfig().databases[ConnectionNames.DefaultConnection];

  it('reads the primary with PostgreSQL defaults', () => {
    expect(config()).toEqual(
      expect.objectContaining({
        host: 'primary',
        port: 5432,
        user: 'app',
        dbName: 'app',
        pool: { min: 1, max: 2 },
        timezone: '+00:00',
        debug: false,
        replicas: [],
      }),
    );
  });

  it('fails without a required variable', () => {
    delete process.env['DB_HOST'];
    expect(config).toThrow(/DB_HOST/);
  });

  it('ignores replica variables unless the read/write cluster is on', () => {
    process.env['DB_READ_HOST_SERVER_1'] = 'replica';
    expect(config().replicas).toEqual([]);
  });

  it('reads replicas in order, filling left-out fields from the primary', () => {
    Object.assign(process.env, {
      DB_USE_READ_WRITE_CLUSTER: 'true',
      DB_READ_HOST_SERVER_2: 'replica-2',
      DB_READ_PORT_SERVER_2: '6432',
      DB_READ_HOST_SERVER_1: 'replica-1',
      DB_READ_USERNAME_SERVER_1: 'reader',
    });

    expect(config().replicas).toEqual([
      {
        host: 'replica-1',
        port: 5432,
        user: 'reader',
        password: 'secret',
        dbName: 'app',
      },
      {
        host: 'replica-2',
        port: 6432,
        user: 'app',
        password: 'secret',
        dbName: 'app',
      },
    ]);
  });

  it('refuses a cluster without replicas or a replica without a host', () => {
    process.env['DB_USE_READ_WRITE_CLUSTER'] = 'true';
    expect(config).toThrow(/at least one/);

    process.env['DB_READ_PORT_SERVER_1'] = '6432';
    expect(config).toThrow(/DB_READ_HOST_SERVER_1/);
  });

  it('refuses an invalid port', () => {
    process.env['DB_PORT'] = 'abc';
    expect(config).toThrow(/Invalid database port/);
  });
});
