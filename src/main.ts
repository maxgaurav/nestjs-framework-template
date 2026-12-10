import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';
import {
  CorsConfig,
  StorageConfig,
  SystemConfig,
  ViewConfig,
} from './environment/environment-types.interface.js';
import {
  INestApplication,
  UnprocessableEntityException,
  ValidationError,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ClusterModule } from './cluster/cluster.module.js';
import { SetupClusterService } from './cluster/services/setup-cluster/setup-cluster.service.js';
import { useContainer } from 'class-validator';
import { ContextInterceptor } from './helpers/interceptors/context/context.interceptor.js';
import { NotFoundConverterInterceptor } from './helpers/interceptors/not-found-converter/not-found-converter.interceptor.js';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorValidationFormatFilter } from './helpers/filters/error-validation-format/error-validation-format.filter.js';
import { StorageErrorFilter } from './helpers/filters/storage-error/storage-error.filter.js';
import { serveLocalPublicDisk } from './file-management/serve-local-public-disk/serve-local-public-disk.js';
import { LoggingService } from './services/logging/logging.service.js';
import helmet from 'helmet';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SessionMapPreviousUrlInterceptor } from './session-manager/interceptors/session-map-previous-url/session-map-previous-url-interceptor.service.js';
import { RedirectFromLoginFilter } from './session-manager/filters/redirect-to-login/redirect-to-login.filter.js';
import { SetupIntendInterceptor } from './session-manager/interceptors/setup-intend/setup-intend.interceptor.js';
import { registerApplicationContext } from './common/application-context.js';
import { TransactionProviderService } from './transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { ClientRepository } from './repositories/client/client.repository.js';
import { corsOrigins } from './auth/helpers/cors-origins/cors-origins.js';
import { TokenLifetimeWarningService } from './auth/services/token-lifetime-warning/token-lifetime-warning.service.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Hold boot logs until LoggingService is attached so every line has one format
    bufferLogs: true,
  });
  app.useLogger(app.get<LoggingService>(LoggingService));
  registerApplicationContext(app);
  // SIGINT: pm2 stopping the old worker on reload; SIGTERM: node --watch, containers. Nest closes the
  // server and waits for in-flight requests (HttpDrainService ends keep-alive connections)
  app.enableShutdownHooks(['SIGINT', 'SIGTERM']);

  const config = app.get(ConfigService);
  // Cookie clients (SPAs) send credentials from their registered origins; boot has no request
  // context, so the lookup gets its own
  const cookieClientOrigins = await app
    .get(TransactionProviderService)
    .createManaged(() => app.get(ClientRepository).cookieClientOrigins());
  // Here rather than in a boot hook, which CLI commands (migration:run on a fresh database) also run
  await app.get(TokenLifetimeWarningService).warnAboutClientsWithoutExpiry();
  app.enableCors({
    exposedHeaders: ['request-id', 'date', 'content-type', 'content-length'],
    origin: corsOrigins(
      config.getOrThrow<CorsConfig>('cors').origins,
      cookieClientOrigins,
    ),
    credentials: true,
  });
  app.use(
    helmet({
      referrerPolicy: {
        policy: ['origin-when-cross-origin'],
      },
      dnsPrefetchControl: false,
      xXssProtection: false,
      hidePoweredBy: true,
    }),
  );

  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      exceptionFactory(errors: ValidationError[]) {
        return new UnprocessableEntityException(
          errors,
          'The given data was invalid.',
        );
      },
    }),
  );

  app.useGlobalFilters(new ErrorValidationFormatFilter());
  app.useGlobalFilters(
    new StorageErrorFilter(app.get(HttpAdapterHost).httpAdapter),
  );
  app.useGlobalFilters(app.get(RedirectFromLoginFilter));
  app.enableVersioning({ type: VersioningType.URI, prefix: 'api/v' });
  setupApiDocumentation(app);

  // Sessions are mounted per route by SessionManagerModule (none on API routes)
  app.useGlobalInterceptors(
    app.get(NotFoundConverterInterceptor),
    app.get(SessionMapPreviousUrlInterceptor),
    app.get(SetupIntendInterceptor),
    new ContextInterceptor(),
  );

  const viewConfig = config.getOrThrow<ViewConfig>('view');
  app.useStaticAssets(viewConfig.publicPath);
  serveLocalPublicDisk(app, config.getOrThrow<StorageConfig>('storage'));
  app.setBaseViewsDir(viewConfig.viewPath);
  app.setViewEngine('twig');

  await app.listen(config.getOrThrow<SystemConfig>('system').port);
  // pm2 (wait_ready) sends traffic to this worker and stops the old one only after this; sent after
  // listen, not in onApplicationBootstrap (which runs before the port is open)
  process.send?.('ready');
}

/**
 * Start cluster to handle main application
 */
async function clusterStart() {
  const app = await NestFactory.create(ClusterModule, { bufferLogs: true });
  app.useLogger(app.get(LoggingService));
  const clusterService = app.get(SetupClusterService);
  clusterService.start(bootstrap);
  return app;
}

/**
 * Setup documentation builder
 * @param app
 */
function setupApiDocumentation(app: INestApplication) {
  const options = new DocumentBuilder()
    .setTitle('Api for {CHANGE TEMPLATE NAME}')
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      name: 'JWT',
      description: 'Enter JWT token',
      in: 'header',
    })
    .build();

  const document = SwaggerModule.createDocument(app, options, {
    // Swagger 12 appends the API version to operation ids; keep the published ids stable
    operationIdFactory: (controllerKey: string, methodKey: string) =>
      `${controllerKey}_${methodKey}`,
  });
  SwaggerModule.setup('api-documentation/v1', app, document);
}

clusterStart()
  .then((app) => {
    const clusterService = app.get(SetupClusterService);
    clusterService.closeEvent.asObservable().subscribe(() => process.exit());
  })
  .catch((err) => console.error(err));
