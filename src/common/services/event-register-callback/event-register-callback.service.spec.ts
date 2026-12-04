import { Logger } from '@nestjs/common';
import { EventRegisterCallbackService } from './event-register-callback.service.js';
import {
  type ManagedScope,
  runInManagedScope,
} from '../../../transaction-manager/managed-scope.js';

describe('EventRegisterCallbackService', () => {
  const service = new EventRegisterCallbackService();

  /** Registers inside a managed scope; `commit` runs its queue as TransactionProviderService does */
  const inScope = <T>(register: () => T) => {
    const scope: ManagedScope = { afterCommit: [] };
    let registered!: T;
    void runInManagedScope(scope, () => {
      registered = register();
      return Promise.resolve();
    });
    return {
      registered,
      commit: async () => {
        for (const afterCommit of scope.afterCommit) {
          await afterCommit();
        }
      },
    };
  };

  // Regression: without a transaction the callback only ran when the caller invoked the
  // returned executioner, although the contract (AGENTS.md) says it runs immediately
  it('runs the callback immediately outside a managed scope', () => {
    const callback = vi.fn(() => 'done');

    service.registerEventCallBacks(callback);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('returns the callback result through the executioner, without running it twice', async () => {
    const callback = vi.fn(() => Promise.resolve(42));

    const executioner = service.registerEventCallBacks(callback);

    expect(await executioner()).toEqual(42);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('runs the callback only after the managed scope commits', async () => {
    const callback = vi.fn(() => Promise.resolve());

    const { registered: executioner, commit } = inScope(() =>
      service.registerEventCallBacks(callback),
    );

    expect(callback).not.toHaveBeenCalled();
    await executioner();
    expect(callback).not.toHaveBeenCalled();
    await commit();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('logs a failing callback instead of leaving an unhandled rejection', async () => {
    const logSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const executioner = service.registerEventCallBacks(() =>
      Promise.reject(new Error('listener broke')),
    );

    await expect(executioner()).rejects.toThrow('listener broke');
    expect(logSpy).toHaveBeenCalledWith(
      'Event callback failed',
      expect.stringContaining('listener broke'),
    );
  });

  it('logs a callback that throws synchronously', async () => {
    const logSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const executioner = service.registerEventCallBacks(() => {
      throw new Error('sync failure');
    });

    await expect(executioner()).rejects.toThrow('sync failure');
    expect(logSpy).toHaveBeenCalled();
  });

  it('logs a failing after-commit callback', async () => {
    const logSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { commit } = inScope(() =>
      service.registerEventCallBacks(() =>
        Promise.reject(new Error('after commit')),
      ),
    );
    await commit();

    expect(logSpy).toHaveBeenCalledWith(
      'Event callback failed',
      expect.stringContaining('after commit'),
    );
  });
});
