# 04 — Transactions, after-commit and the e2e harness

**Status: done.**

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

- [x] **`TransactionProviderService`** on the MikroORM `EntityManager`:
  - [x] `createManaged<T>(callback: (em: EntityManager) => Promise<T>, options?)` wraps
        `em.transactional()`. Nested calls become savepoints. Flushing happens at the end of the
        scope;
  - [x] **before opening a nested scope, flush the current one** (`em.getContext(false)`, when
        `isInTransaction()`). Without this, a nested fork flushes the parent's pending changes
        inside its savepoint, and a rollback loses them silently (spike S3). Port the spike's
        `ManagedTransactionService` (`spike/mikro-orm`) as the starting point;
  - [x] a managed-scope stack held in `AsyncLocalStorage`, each scope with its own after-commit queue;
  - [x] `currentScope()` for the callback service;
  - [x] remove `create()`, `setParentTransaction()`, `getParentTransaction()` and
        `getCurrentTransactionFromNamespace()`. Nothing outside the e2e harness uses them after
        this phase.
- [x] **`TransactionInterceptor`**: same decorator usage (`@UseInterceptors(TransactionInterceptor)`),
      now `createManaged(() => firstValueFrom(next.handle()))`. It no longer sets
      `req.scopeTransaction`.
- [x] **`EventRegisterCallbackService.registerEventCallBacks(callback)`**: drop the `transaction`
      parameter. Inside a managed scope, queue the callback; outside one, run it now. Keep the
      executioner return value and the "failures are logged, never unhandled" rule. Update
      `TransactionCallback` in `src/interfaces/transaction-callback.interface.ts`.
- [x] **Remove `@ReqTransaction()`** and `scopeTransaction` from `src/express.d.ts`. Update the
      callers: `OauthController`, `AuthorizationCompletionService` (took over from
      `AuthorizationController` in OAuth phase 03), the test probe.
- [x] **E2E harness** (`test/basic-e2e-setup.ts`):
  - [x] `managedTransaction(app, callback)`: fork the EntityManager, open the test transaction
        through `createManaged`, keep the forced-rollback marker error, and expose the active test
        context;
  - [x] the request middleware runs each request inside **`TransactionContext.create(testEm, next)`**
        while a test transaction is active. **Not** `RequestContext.create`: that forks the
        EntityManager, and the fork leaves the transaction (spike S1). Context resolution prefers
        the transaction context, so the app's `RequestContextMiddleware` needs no test-specific
        logic;
  - [x] assertions inside a test transaction use its own EntityManager after `em.clear()`. A fork is
        outside the transaction and cannot see its rows;
  - [x] delete `TestingTransactionInterceptor`: nesting now comes from the shared context, not from a
        parent-transaction setter;
  - [x] keep `await app.listen(0)` and its comment: the server must not inherit a test context.
- [x] **Port `test/transaction/transaction.e2e-spec.ts` and its probe module** to entities and
      repositories. **The three tests and their assertions stay the same**: - guards and validators see test data; - the request scope commits into the test transaction and runs after-commit callbacks; - a failed request rolls back only its own changes.
- [x] Add a test for a **nested `createManaged` inside a request** (savepoint released, outer
      callbacks still queued until the request commits).
- [x] Add the spike's **regression test for a failing nested scope**: the outer scope has
      **unflushed** changes, the nested scope flushes and throws. The outer row must still be saved,
      and the nested row and its callback dropped.
- [x] Add a test for the **missing context guard**: a repository call outside any context throws.

## Check

- The ported transaction e2e passes. The other e2e specs still pass on Sequelize, which keeps its
  cls-hooked path until phase 05 moves each call site.
- `npm run typecheck`, `npm run lint`, `npm test` are clean.

## Outcome

Run 2026-12-04 on `feature/oauth-hardening`, committed.

**What changed**

- `TransactionProviderService.createManaged(callback: (em) => Promise<T>, options?)`: flushes
  the outer scope when one is open, opens `em.transactional()` (a savepoint when nested), runs the
  callback as a new managed scope, then runs that scope's after-commit queue. `create()`,
  `setParentTransaction()`, `getParentTransaction()` and `getCurrentTransactionFromNamespace()`
  are gone.
- The scope stack is `src/transaction-manager/managed-scope.ts` (`AsyncLocalStorage`,
  `currentManagedScope()`), so `EventRegisterCallbackService` reads it without depending on the
  transaction manager in DI.
- `registerEventCallBacks(callback)`: queued on the innermost scope, run when it commits, dropped
  when it rolls back; outside a scope it runs now. Same executioner and logging contract.
- `@ReqTransaction()`, `req.scopeTransaction` and every `transaction` argument in the controllers
  and `AuthorizationCompletionService` are gone. `consumeCode` no longer passes its transaction.
- E2E harness: `managedTransaction(app, async (em) => …)` forks the EntityManager, opens the test
  transaction with `createManaged` and keeps the rollback marker. The request middleware runs
  requests in `TransactionContext.create(testEm, next)`. `TestingTransactionInterceptor` is
  deleted. `app.listen(0)` and its comment stay.
- AGENTS.md: the Transactions, Events, Mail and Testing bullets describe the new API (the full
  rewrite stays in phase 10).

**Transition (until phase 05).** Sequelize still runs every repository. Each managed scope also
opens a Sequelize transaction inside the MikroORM one, nested in the transaction cls-hooked holds
(a savepoint), so Sequelize queries commit and roll back with the scope
(`legacySequelizeTransaction`). The harness puts requests into both: the MikroORM transaction
context and the cls-hooked namespace. The two run on separate connections, so a row written
through one is not visible to the other until commit. The first transaction test (the OAuth
token flow) still asserts through Sequelize for that reason; phase 05 ports it.

**Semantics kept.** A scope's callbacks run when **that** scope commits. A request scope inside a
test transaction is a savepoint whose callbacks run on release, as the Sequelize version did.

**Tests**

- `test/transaction/transaction.e2e-spec.ts`: the three tests keep their assertions. The probe now
  writes `UserEntity` through MikroORM. New tests:
  - a nested scope inside a request is released first, and the request's callbacks wait for the
    request (`committedBeforeResponse` = `[nested]`, then `[nested, outer]`);
  - the spike S3 regression: unflushed outer changes survive a failing nested scope, and the
    nested row and callback are dropped. It fails when the parent flush is removed;
  - outside a test transaction the request really commits, then runs callbacks;
  - the global EntityManager outside any context throws.
- Unit: the callback service spec uses a managed scope instead of a Sequelize transaction double.
  The interceptor spec no longer expects `scopeTransaction`.
- `npm run build`, `typecheck`, `lint` pass. `npm test`: 346 passed. `npm run test:e2e`: 101 passed
  (97 + 4 new transaction tests).
