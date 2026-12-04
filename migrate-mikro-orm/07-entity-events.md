# 07 — Entity events

**Status: done.**

Goal: keep AGENTS.md's record-change event pattern ("emit from repositories or model lifecycle hooks,
after commit") working, with MikroORM change sets in place of Sequelize hooks. Projects built on the
template use this for flows such as "user created" and "user verified".

## Design

- **Lifecycle subscribers** replace model hooks. A subscriber is an `@Injectable()` that registers
  itself with `em.getEventManager()` in its constructor, so it gets DI. It is registered in the
  owning module's `providers`.
- `afterCreate` / `afterUpdate` / `afterDelete` get the change set (`changeSet.payload`, original
  data). The subscriber decides whether a transition happened, such as a status that changed to
  `verified`.
- The subscriber **never emits directly**. It queues
  `eventEmitter.emit(SystemEvents.X, new XEvent(...))` with
  `EventRegisterCallbackService.registerEventCallBacks`, so listeners run after commit (phase 04
  queue).
- Event names stay in the `SystemEvents` enum; event classes live in `<module>/events/*.event.ts`;
  `@OnEvent` handlers live only in `<module>/listeners/*.listener.ts`. No change to these rules.
- **Bulk native operations** (`nativeUpdate`, `nativeDelete`, `insertMany`) do not fire subscribers.
  A repository using them emits the record event itself.
- **Pure entity logic** with no services (normalising an email, setting a default) can use entity
  hooks (`@BeforeCreate`, `@BeforeUpdate`).

## Tasks

- [x] A small helper for subscribers: `changedFields(changeSet)` and
      `changedTo(changeSet, field, value)`. Unit test them; they are the transition logic.
- [x] An example subscriber and event for the template: `UserCreatedEvent` (`user.created` in
      `SystemEvents`) with a listener. Add a `user.updated` example with changed fields only if it
      stays small.
- [x] An e2e probe:
      - creating a user through a transactional request fires the listener **after** commit;
      - a failing request fires nothing;
      - a nested savepoint that rolls back drops its events.
- [x] Check that `EventRegisterCallbackService` callers in mail (AGENTS.md: mail after commit from a
      listener) still work.

## Check

- The probe e2e passes. The other e2e specs are unchanged.
- `npm run typecheck`, `npm run lint`, `npm test` are clean.

## Outcome

Done.

- `src/databases/subscribers/change-set.ts`: `changedFields` (payload keys without `updated_at`)
  and `changedTo` (written value equals the target and the original did not; an insert counts),
  with a unit spec.
- `SystemEvents.UserCreated` (`user.created`), `src/user/events/user-created.event.ts`,
  `src/user/subscribers/user.subscriber.ts` (`afterCreate` queues the emit on the managed scope)
  and `src/user/listeners/user-created.listener.ts` (logs), registered in `UserModule`.
- The subscriber queues `emitAsync`, not `emit`: the after-commit queue awaits the listeners, and
  a failing async listener is logged by the queue instead of becoming an unhandled rejection.
- **Fix in the phase 04 scope:** `createManaged` now flushes **inside** the managed scope before
  `em.transactional` returns. `em.transactional` flushed after the callback had left the scope,
  so a subscriber's `afterCreate` queued its callback on the outer scope (or ran it immediately,
  before commit). Two probe tests fail without the in-scope flush.
- E2E: `test/transaction/transaction-probe.module.ts` records `user.created` events and whether the
  row was visible outside the transaction when each arrived. The existing transaction specs now
  assert the events: after the request scope commits, nothing for a failed request, nothing for a
  failed nested savepoint, and a really committed row is visible to the listener.
- Mail: no runtime caller of `registerEventCallBacks` exists yet (MailService only documents the
  pattern); nothing to port.
- Not done: a `user.updated` example. The helpers cover the transition logic; a project adds the
  update event when it has a field worth announcing.
- New-project simplification: no model-hook compatibility layer; AGENTS.md now names subscribers.
- Checks: build, typecheck, lint, unit (344), e2e (112), `dist/main.js` boot and `/health`.
