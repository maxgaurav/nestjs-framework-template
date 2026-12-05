import {
  migrationNames,
  migrationTimestamp,
} from './make-migration.service.js';

describe('migration names', () => {
  const at = new Date(2026, 0, 5, 9, 3, 7);

  it('stamps the local date and time, zero-padded', () => {
    expect(migrationTimestamp(at)).toEqual('20260105090307');
  });

  it('names the file after the given name and the class in PascalCase', () => {
    expect(migrationNames('create-user_profiles', at)).toEqual({
      fileName: '20260105090307-create-user_profiles.ts',
      className: 'Migration20260105090307CreateUserProfiles',
    });
  });

  it.each(['', '1st-table', 'drop users', '../escape', 'a.b'])(
    'refuses %j',
    (name) => {
      expect(() => migrationNames(name, at)).toThrow(/Invalid migration name/);
    },
  );
});
