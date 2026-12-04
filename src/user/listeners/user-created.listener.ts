import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { SystemEvents } from '../../system-events/system-events.js';
import { UserCreatedEvent } from '../events/user-created.event.js';

/**
 * Example listener: runs after the user's transaction committed (welcome mail, audit, …)
 */
@Injectable()
export class UserCreatedListener {
  private readonly logger = new Logger(UserCreatedListener.name);

  @OnEvent(SystemEvents.UserCreated)
  public handle(event: UserCreatedEvent): void {
    this.logger.log(`User ${event.userId} created`);
  }
}
