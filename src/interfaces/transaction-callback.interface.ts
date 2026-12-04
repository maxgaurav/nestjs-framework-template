export interface TransactionCallback {
  registerEventCallBacks<T = unknown>(
    callback: () => Promise<T> | T,
  ): CallbackExecutioner<T>;
}

export type CallbackExecutioner<T = unknown> = () => Promise<T> | T;
