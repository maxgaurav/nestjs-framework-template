import {
  Global,
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { signInThrottlerOptions } from './rate-limits/sign-in-throttlers.js';
import { NoStoreMiddleware } from './middlewares/no-store/no-store.middleware.js';
import { AuthService } from './services/auth/auth.service.js';
import { HashEncryptService } from './services/hash-encrypt/hash-encrypt.service.js';
import { WebGuard } from './guards/web/web.guard.js';
import { IntendManagerService } from '../session-manager/services/intend-manager/intend-manager.service.js';
import { JwtTokenManagerService } from './services/jwt-token-manager/jwt-token-manager.service.js';
import { JwtModule } from '@nestjs/jwt';
import { TokenRequestService } from './services/token-request/token-request.service.js';
import { AuthorizationCompletionService } from './services/authorization-completion/authorization-completion.service.js';
import { OauthController } from './controllers/oauth/oauth.controller.js';
import { AccessTokenRepoService } from './services/oauth/access-token-repo/access-token-repo.service.js';
import { RefreshTokenRepoService } from './services/oauth/refresh-token-repo/refresh-token-repo.service.js';
import { AuthorizationLoginService } from './services/authorization-login/authorization-login.service.js';
import { AuthorizationRedirector } from './redirections/authorization/authorization.redirector.js';
import { ImplicitPasswordGrantType } from './grant-types/implicit-password/implicit-password.grant-type.js';
import { ClientIdExistsValidator } from './validators/client-id-exists/client-id-exists.validator.js';
import { RedirectUriRegisteredValidator } from './validators/redirect-uri-registered/redirect-uri-registered.validator.js';
import { ProofKeyExchangeGrantType } from './grant-types/proof-key-exchage/proof-key-exchange.grant-type.js';
import { RefreshTokenGrantType } from './grant-types/refresh-token/refresh-token.grant-type.js';
import { AuthorizationCodeGrantType } from './grant-types/authorization-code/authorization-code.grant-type.js';
import { AuthorizationController } from './controllers/authorization/authorization.controller.js';
import { PasswordRedirector } from './redirections/password/password.redirector.js';
import { RestartLoginRedirector } from './redirectors/restart-login/restart-login.redirector.js';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useClass: JwtTokenManagerService,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: signInThrottlerOptions,
    }),
  ],
  providers: [
    AuthService,
    HashEncryptService,
    WebGuard,
    IntendManagerService,
    JwtTokenManagerService,
    TokenRequestService,
    AuthorizationCompletionService,
    AccessTokenRepoService,
    RefreshTokenRepoService,
    AuthorizationLoginService,
    AuthorizationRedirector,
    ImplicitPasswordGrantType,
    ClientIdExistsValidator,
    RedirectUriRegisteredValidator,
    ProofKeyExchangeGrantType,
    AuthorizationCodeGrantType,
    RefreshTokenGrantType,
    PasswordRedirector,
    RestartLoginRedirector,
  ],
  controllers: [OauthController, AuthorizationController],
  exports: [
    AuthService,
    HashEncryptService,
    AccessTokenRepoService,
    RefreshTokenRepoService,
  ],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(NoStoreMiddleware)
      .forRoutes({ path: 'oauth/token', method: RequestMethod.ALL });
  }
}
