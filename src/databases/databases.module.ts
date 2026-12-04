import {
  MiddlewareConsumer,
  Module,
  NestModule,
  OnModuleInit,
} from '@nestjs/common';
import { MikroORM } from '@mikro-orm/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import { DatabaseConfigService } from './services/database-config/database-config.service.js';
import { RequestContextMiddleware } from './middlewares/request-context/request-context.middleware.js';

@Module({
  imports: [
    MikroOrmModule.forRootAsync({
      useClass: DatabaseConfigService,
      imports: [ConfigModule],
      driver: PostgreSqlDriver,
    }),
  ],
  providers: [ConfigService, DatabaseConfigService],
  // MikroOrmModule.forRootAsync registers a global module: MikroORM and EntityManager need no export
})
export class DatabasesModule implements NestModule, OnModuleInit {
  constructor(private readonly orm: MikroORM) {}

  /**
   * MikroORM opens its pool on the first query; the health check reports a pool that was never
   * opened as down, so open it at boot
   */
  async onModuleInit(): Promise<void> {
    await this.orm.connect();
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('{*splat}');
  }
}
