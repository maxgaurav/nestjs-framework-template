import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { EventArgs, EventSubscriber } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { UserEntity } from '../../databases/entities/user.entity.js';
import { EventRegisterCallbackService } from '../../common/services/event-register-callback/event-register-callback.service.js';
import { SystemEvents } from '../../system-events/system-events.js';
import { UserCreatedEvent } from '../events/user-created.event.js';

/**
 * Record-change events for users. Runs at flush, inside the transaction, so it only queues the
 * event: listeners run after the managed scope commits, and never for a rolled-back one.
 * Bulk native operations (`nativeUpdate`, `nativeDelete`, `insertMany`) do not reach subscribers.
 */
@Injectable()
export class UserSubscriber implements EventSubscriber<UserEntity> {
  constructor(
    em: EntityManager,
    private readonly events: EventEmitter2,
    private readonly callbacks: EventRegisterCallbackService,
  ) {
    em.getEventManager().registerSubscriber(this);
  }

  getSubscribedEntities() {
    return [UserEntity];
  }

  afterCreate({ entity }: EventArgs<UserEntity>): void {
    const event = new UserCreatedEvent(entity.id, entity.email);
    // emitAsync: the after-commit queue awaits the listeners and logs their failures
    this.callbacks.registerEventCallBacks(() =>
      this.events.emitAsync(SystemEvents.UserCreated, event),
    );
  }
}
