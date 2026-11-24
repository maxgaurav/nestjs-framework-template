# 04 — Transactions, after-commit and the e2e harness

**Status: not started.**

Goal: the transaction manager, the after-commit queue and the e2e harness run on MikroORM, with the
behaviour the current `test/transaction/transaction.e2e-spec.ts` asserts.

## Design

```
HTTP request
  └─ RequestContextMiddleware      fork the EntityManager (or reuse the test's)
      └─ TransactionInterceptor    transactionProvider.createManaged(() => handler)
          └─ em.transactional()    BEGIN, or SAVEPOINT when nested
              ├─ guards / services / repositories use the context em; no transaction argument
              ├─ registerEventCallBacks(cb)  → queued on the current managed scope
              └─ on success: flush → COMMIT / RELEASE → run queued callbacks
                 on failure: ROLLBACK (TO SAVEPOINT) → drop queued callbacks
```

## Tasks

- [ ] **`TransactionProviderService`** on the MikroORM `EntityManager`:
  - [ ] `createManaged<T>(callback: (em: EntityManager) => Promise<T>, options?)` wraps
        `em.transactional()`. Nested calls become savepoints. Flushing happens at the end of the
        scope;
  - [ ] **before opening a nested scope, flush the current one** (`em.getContext(false)`, when
        `isInTransaction()`). Without this, a nested fork flushes the parent's pending changes
        inside its savepoint, and a rollback loses them silently (spike S3). Port the spike's
        `ManagedTransactionService` (`spike/mikro-orm`) as the starting point;
  - [ ] a managed-scope stack held in `AsyncLocalStorage`, each scope with its own after-commit queue;
  - [ ] `currentScope()` for the callback service;
  - [ ] remove `create()`, `setParentTransaction()`, `getParentTransaction()` and
        `getCurrentTransactionFromNamespace()`. Nothing outside the e2e harness uses them after
        this phase.
- [ ] **`TransactionInterceptor`**: same decorator usage (`@UseInterceptors(TransactionInterceptor)`),
      now `createManaged(() => firstValueFrom(next.handle()))`. It no longer sets
      `req.scopeTransaction`.
- [ ] **`EventRegisterCallbackService.registerEventCallBacks(callback)`**: drop the `transaction`
      parameter. Inside a managed scope, queue the callback; outside one, run it now. Keep the
      executioner return value and the "failures are logged, never unhandled" rule. Update
      `TransactionCallback` in `src/interfaces/transaction-callback.interface.ts`.
- [ ] **Remove `@ReqTransaction()`** and `scopeTransaction` from `src/express.d.ts`. Update the
      callers: `OauthController`, `AuthorizationCompletionService` (took over from
      `AuthorizationController` in OAuth phase 03), the test probe.
- [ ] **E2E harness** (`test/basic-e2e-setup.ts`):
  - [ ] `managedTransaction(app, callback)`: fork the EntityManager, open the test transaction
        through `createManaged`, keep the forced-rollback marker error, and expose the active test
        context;
  - [ ] the request middleware runs each request inside **`TransactionContext.create(testEm, next)`**
        while a test transaction is active. **Not** `RequestContext.create`: that forks the
        EntityManager, and the fork leaves the transaction (spike S1). Context resolution prefers
        the transaction context, so the app's `RequestContextMiddleware` needs no test-specific
        logic;
  - [ ] assertions inside a test transaction use its own EntityManager after `em.clear()`. A fork is
        outside the transaction and cannot see its rows;
  - [ ] delete `TestingTransactionInterceptor`: nesting now comes from the shared context, not from a
        parent-transaction setter;
  - [ ] keep `await app.listen(0)` and its comment: the server must not inherit a test context.
- [ ] **Port `test/transaction/transaction.e2e-spec.ts` and its probe module** to entities and
      repositories. **The three tests and their assertions stay the same**:
      - guards and validators see test data;
      - the request scope commits into the test transaction and runs after-commit callbacks;
      - a failed request rolls back only its own changes.
- [ ] Add a test for a **nested `createManaged` inside a request** (savepoint released, outer
      callbacks still queued until the request commits).
- [ ] Add the spike's **regression test for a failing nested scope**: the outer scope has
      **unflushed** changes, the nested scope flushes and throws. The outer row must still be saved,
      and the nested row and its callback dropped.
- [ ] Add a test for the **missing context guard**: a repository call outside any context throws.

## Check

- The ported transaction e2e passes. The other e2e specs still pass on Sequelize, which keeps its
  cls-hooked path until phase 05 moves each call site.
- `npm run typecheck`, `npm run lint`, `npm test` are clean.

## Outcome

_Not run yet._
