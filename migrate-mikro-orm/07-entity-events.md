# 07 — Entity events

**Status: not started.**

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

- [ ] A small helper for subscribers: `changedFields(changeSet)` and
      `changedTo(changeSet, field, value)`. Unit test them; they are the transition logic.
- [ ] An example subscriber and event for the template: `UserCreatedEvent` (`user.created` in
      `SystemEvents`) with a listener. Add a `user.updated` example with changed fields only if it
      stays small.
- [ ] An e2e probe:
      - creating a user through a transactional request fires the listener **after** commit;
      - a failing request fires nothing;
      - a nested savepoint that rolls back drops its events.
- [ ] Check that `EventRegisterCallbackService` callers in mail (AGENTS.md: mail after commit from a
      listener) still work.

## Check

- The probe e2e passes. The other e2e specs are unchanged.
- `npm run typecheck`, `npm run lint`, `npm test` are clean.

## Outcome

_Not run yet._
