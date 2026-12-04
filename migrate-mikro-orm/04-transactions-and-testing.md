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
  - [ ] the request middleware runs each request inside `RequestContext.create(testEm, next)` while a
        test transaction is active. The app's own `RequestContextMiddleware` then reuses that context
        (phase 02);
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
- [ ] Add a test for the **missing context guard**: a repository call outside any context throws.

## Check

- The ported transaction e2e passes. The other e2e specs still pass on Sequelize, which keeps its
  cls-hooked path until phase 05 moves each call site.
- `npm run typecheck`, `npm run lint`, `npm test` are clean.

## Outcome

_Not run yet._
