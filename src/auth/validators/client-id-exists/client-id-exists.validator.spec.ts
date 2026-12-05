import { vi } from 'vitest';
import { ClientIdExistsValidator } from './client-id-exists.validator.js';
import type { ClientRepository } from '../../../repositories/client/client.repository.js';

const VALID_ID = '7d5f4c2a-1b3e-4f6a-9c8d-0e1f2a3b4c5d';

describe('ClientIdExistsValidator', () => {
  const find = vi.fn();
  const validator = new ClientIdExistsValidator({
    find,
  } as unknown as ClientRepository);

  afterEach(() => {
    find.mockReset();
  });

  it('names the problem', () =>
    expect(validator.defaultMessage()).toEqual('The client id is not valid'));

  it.each([null, undefined, ''])(
    'leaves a missing value (%j) to @IsNotEmpty',
    async (value) => {
      expect(await validator.validate(value)).toBe(true);
      expect(find).not.toHaveBeenCalled();
    },
  );

  // Regression: a non-UUID reached the database lookup and failed the request with a 500
  it('skips the lookup for a malformed id (left to @IsUUID)', async () => {
    expect(await validator.validate('not-a-uuid')).toBe(true);
    expect(find).not.toHaveBeenCalled();
  });

  it.each([
    [null, false],
    [{ is_revoked: true }, false],
    [{ is_revoked: false }, true],
  ])('with client %j answers %s', async (client, valid) => {
    find.mockResolvedValue(client);
    expect(await validator.validate(VALID_ID)).toBe(valid);
    expect(find).toHaveBeenCalledWith(VALID_ID);
  });
});
