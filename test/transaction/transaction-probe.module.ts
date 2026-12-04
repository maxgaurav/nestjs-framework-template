import {
  BadRequestException,
  Body,
  Controller,
  Injectable,
  Module,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { IsBoolean, IsEmail, IsOptional } from 'class-validator';
import { OnEvent } from '@nestjs/event-emitter';
import { MikroORM } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { AppModule } from '../../src/app.module.js';
import { TransactionInterceptor } from '../../src/transaction-manager/interceptors/transaction/transaction.interceptor.js';
import { TransactionProviderService } from '../../src/transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { EventRegisterCallbackService } from '../../src/common/services/event-register-callback/event-register-callback.service.js';
import { UserEntity } from '../../src/databases/entities/user.entity.js';
import { SystemEvents } from '../../src/system-events/system-events.js';
import { UserCreatedEvent } from '../../src/user/events/user-created.event.js';

/**
 * Test-only state: records which after-commit callbacks fired.
 */
@Injectable()
export class TransactionProbeState {
  public committedEmails: string[] = [];
  /** `user.created` events received, and whether the row was committed when each arrived */
  public createdUsers: { email: string; committed: boolean }[] = [];
}

/**
 * Records `user.created` events (emitted by the app's UserSubscriber)
 */
@Injectable()
export class UserCreatedRecorder {
  constructor(
    private readonly orm: MikroORM,
    private readonly state: TransactionProbeState,
  ) {}

  @OnEvent(SystemEvents.UserCreated)
  public async record(event: UserCreatedEvent): Promise<void> {
    // A fork is outside every transaction: it sees the row only once it is committed
    const committed = await this.orm.em
      .fork()
      .findOne(UserEntity, { id: event.userId });
    this.state.createdUsers.push({
      email: event.email,
      committed: committed !== null,
    });
  }
}

class CreateProbeUserDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsBoolean()
  fail?: boolean;

  /** Also create this user in a nested managed scope */
  @IsOptional()
  @IsEmail()
  nestedEmail?: string;

  /** Make the nested scope fail after flushing its user */
  @IsOptional()
  @IsBoolean()
  nestedFail?: boolean;
}

class NestedScopeFailure extends Error {}

/**
 * Test-only controller that exercises the production transaction flow:
 * `TransactionInterceptor`, nested `createManaged` scopes and after-commit callbacks.
 */
@Controller('transaction-probe')
export class TransactionProbeController {
  constructor(
    private readonly em: EntityManager,
    private readonly transactions: TransactionProviderService,
    private readonly eventCallbacks: EventRegisterCallbackService,
    private readonly state: TransactionProbeState,
  ) {}

  @Post('users')
  @UseInterceptors(TransactionInterceptor)
  public async store(
    @Body() dto: CreateProbeUserDto,
  ): Promise<{ email: string; committedBeforeResponse: string[] }> {
    // Not flushed here: the request scope writes it when it commits
    this.em.create(UserEntity, { email: dto.email });
    this.recordAfterCommit(dto.email);

    if (dto.nestedEmail) {
      await this.createNested(dto.nestedEmail, dto.nestedFail ?? false);
    }

    if (dto.fail) {
      throw new BadRequestException('Intentional failure after insert');
    }

    return {
      email: dto.email,
      committedBeforeResponse: [...this.state.committedEmails],
    };
  }

  private async createNested(email: string, fail: boolean): Promise<void> {
    try {
      await this.transactions.createManaged(async (em) => {
        em.create(UserEntity, { email });
        await em.flush();
        this.recordAfterCommit(email);
        if (fail) {
          throw new NestedScopeFailure();
        }
      });
    } catch (error) {
      if (!(error instanceof NestedScopeFailure)) {
        throw error;
      }
    }
  }

  private recordAfterCommit(email: string): void {
    this.eventCallbacks.registerEventCallBacks(() => {
      this.state.committedEmails.push(email);
    });
  }
}

@Module({
  imports: [AppModule],
  controllers: [TransactionProbeController],
  providers: [TransactionProbeState, UserCreatedRecorder],
})
export class TransactionProbeModule {}
