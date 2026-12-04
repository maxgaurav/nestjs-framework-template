import { Module } from '@nestjs/common';
import { UserSubscriber } from './subscribers/user.subscriber.js';
import { UserCreatedListener } from './listeners/user-created.listener.js';

@Module({
  imports: [],
  providers: [UserSubscriber, UserCreatedListener],
  exports: [],
})
export class UserModule {}
