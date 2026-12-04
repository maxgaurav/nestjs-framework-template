import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorFunction,
  MemoryHealthIndicator,
  MikroOrmHealthIndicator,
  SequelizeHealthIndicator,
} from '@nestjs/terminus';
import { ConfigService } from '@nestjs/config';
import { ConnectionNames } from '../../../databases/connection-names.js';
import { InjectConnection } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { OnEvent } from '@nestjs/event-emitter';
import { SystemEvents } from '../../../system-events/system-events.js';
import { ProcessMessagingService } from '../../../common/services/process-messaging/process-messaging.service.js';
import { CommunicationCommands } from '../../../cluster/communication-commands.js';
import { SystemConfig } from '../../../environment/environment-types.interface.js';
import { ApiExcludeController } from '@nestjs/swagger';

@ApiExcludeController()
@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private memoryHealth: MemoryHealthIndicator,
    private configService: ConfigService,
    private sequelizeHealthCheck: SequelizeHealthIndicator,
    private mikroOrmHealthCheck: MikroOrmHealthIndicator,
    @InjectConnection(ConnectionNames.DefaultConnection)
    private defaultConnection: Sequelize,
    private processMessaging: ProcessMessagingService,
  ) {}

  /**
   * Main health check action
   */
  @Get()
  @HealthCheck()
  public check() {
    const systemConfig = this.configService.getOrThrow<SystemConfig>('system');
    const databaseKey = `database-${ConnectionNames.DefaultConnection}`;
    // Both connections report under one key, so the response keeps its shape; the Sequelize
    // check goes with Sequelize (phase 09 of the MikroORM migration)
    const checks: HealthIndicatorFunction[] = [
      () => this.mikroOrmHealthCheck.pingCheck(databaseKey),
      () =>
        this.sequelizeHealthCheck.pingCheck(databaseKey, {
          connection: this.defaultConnection,
        }),
    ];

    if (systemConfig.checkMemory) {
      checks.push(
        () =>
          this.memoryHealth.checkRSS(
            'process-rss-memory',
            systemConfig.maxRssMemory,
          ),
        () =>
          this.memoryHealth.checkHeap(
            'process-heap-memory',
            systemConfig.maxHeapMemory,
          ),
      );
    }

    return this.health.check(checks);
  }

  /**
   * Triggers health check and sends information to master process
   */
  @OnEvent(SystemEvents.SelfHealthStatus)
  public checkOnCommand() {
    let result: HealthCheckResult | Error;

    this.check()
      .then((status) => {
        result = status;
      })
      .catch((err: Error) => {
        result = err;
      })
      .finally(() =>
        this.processMessaging.sendCommand<HealthCheckResult | Error>(
          CommunicationCommands.HealthCheckStatus,
          result,
        ),
      );
  }
}
