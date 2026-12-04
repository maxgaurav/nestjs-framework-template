import { Injectable, Logger } from '@nestjs/common';
import { CallbackExecutioner } from '../../../interfaces/transaction-callback.interface.js';
import { currentManagedScope } from '../../../transaction-manager/managed-scope.js';

@Injectable()
export class EventRegisterCallbackService {
  private readonly logger = new Logger(EventRegisterCallbackService.name);

  /**
   * Runs `callback` after the current managed transaction scope commits, or **immediately**
   * outside one. A scope that rolls back drops it.
   *
   * The returned executioner gives access to the outcome: outside a scope it returns the
   * callback's result (a promise); inside one it resolves at once, because a rolled-back scope
   * never runs the callback and awaiting it would hang. Callers do not need to invoke it for the
   * callback to run. Failures are logged, never unhandled.
   */
  public registerEventCallBacks<T = unknown>(
    callback: () => Promise<void | T> | void | T,
  ): CallbackExecutioner<T> {
    const scope = currentManagedScope();
    if (scope) {
      scope.afterCommit.push(async () => {
        try {
          await callback();
        } catch (error) {
          this.logFailure(error);
        }
      });
      return () => Promise.resolve() as unknown as T;
    }

    const result = this.runNow(callback);
    // Callers may ignore the executioner: log a failure instead of an unhandled rejection
    result.catch((error: unknown) => this.logFailure(error));
    return () => result as unknown as T;
  }

  private runNow<T>(
    callback: () => Promise<void | T> | void | T,
  ): Promise<void | T> {
    try {
      return Promise.resolve(callback());
    } catch (error) {
      return Promise.reject(
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  private logFailure(error: unknown): void {
    this.logger.error(
      'Event callback failed',
      error instanceof Error ? error.stack : String(error),
    );
  }
}
