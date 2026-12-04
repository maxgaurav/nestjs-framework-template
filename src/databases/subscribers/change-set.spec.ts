import type { ChangeSet } from '@mikro-orm/core';
import { changedFields, changedTo } from './change-set.js';

interface Account {
  id: number;
  status: string;
  email: string;
  updated_at: Date;
}

const changeSet = (
  payload: Partial<Account>,
  originalEntity?: Partial<Account>,
) => ({ payload, originalEntity }) as unknown as ChangeSet<Account>;

describe('changedFields', () => {
  it('lists the written properties without the timestamp', () => {
    expect(
      changedFields(changeSet({ email: 'a@b.c', updated_at: new Date() })),
    ).toEqual(['email']);
  });

  it('is empty without a change set', () => {
    expect(changedFields(undefined)).toEqual([]);
  });
});

describe('changedTo', () => {
  it('sees a transition to the value', () => {
    expect(
      changedTo(
        changeSet({ status: 'verified' }, { status: 'pending' }),
        'status',
        'verified',
      ),
    ).toBe(true);
  });

  it('counts an insert with the value', () => {
    expect(
      changedTo(changeSet({ status: 'verified' }), 'status', 'verified'),
    ).toBe(true);
  });

  it('ignores a write of the value it already had', () => {
    expect(
      changedTo(
        changeSet({ status: 'verified' }, { status: 'verified' }),
        'status',
        'verified',
      ),
    ).toBe(false);
  });

  it('ignores another value, another field and no change set', () => {
    expect(
      changedTo(
        changeSet({ status: 'blocked' }, { status: 'pending' }),
        'status',
        'verified',
      ),
    ).toBe(false);
    expect(changedTo(changeSet({ email: 'a@b.c' }), 'status', 'verified')).toBe(
      false,
    );
    expect(changedTo<Account, 'status'>(undefined, 'status', 'verified')).toBe(
      false,
    );
  });
});
