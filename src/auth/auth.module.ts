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
import { TokenLifetimeWarningService } from './services/token-lifetime-warning/token-lifetime-warning.service.js';
import { TokenCookiesService } from './services/token-cookies/token-cookies.service.js';
import { TokenResponseService } from './services/token-response/token-response.service.js';
import { LogoutService } from './services/logout/logout.service.js';
import { TokenIssuerService } from './services/token-issuer/token-issuer.service.js';
import { AuthorizationRequestService } from './services/authorization-request/authorization-request.service.js';
import { OauthController } from './controllers/oauth/oauth.controller.js';
import { AuthorizationLoginService } from './services/authorization-login/authorization-login.service.js';
import { AuthorizationRedirector } from './redirections/authorization/authorization.redirector.js';
import { ImplicitPasswordGrantType } from './grant-types/implicit-password/implicit-password.grant-type.js';
import { ClientIdExistsValidator } from './validators/client-id-exists/client-id-exists.validator.js';
import { RedirectUriRegisteredValidator } from './validators/redirect-uri-registered/redirect-uri-registered.validator.js';
import { RefreshTokenGrantType } from './grant-types/refresh-token/refresh-token.grant-type.js';
import { AuthorizationCodeGrantType } from './grant-types/authorization-code/authorization-code.grant-type.js';
import { AuthorizationController } from './controllers/authorization/authorization.controller.js';
import { PasswordRedirector } from './redirections/password/password.redirector.js';
import { RestartLoginRedirector } from './redirectors/restart-login/restart-login.redirector.js';
import { AuthenticationModule } from '@nestjs/authentication';
import { authenticationOptions } from './helpers/authentication-options/authentication-options.js';
import type {
  MfaConfig,
  PasskeyConfig,
  SystemConfig,
} from '../environment/environment-types.interface.js';
import { DatabaseMfaStore } from './stores/database-mfa/database-mfa.store.js';
import { DatabasePasskeyStore } from './stores/database-passkey/database-passkey.store.js';
import { UnusedSessionStore } from './stores/unused-session/unused-session.store.js';
import { AuthorizationSignInService } from './services/authorization-sign-in/authorization-sign-in.service.js';
import { AuthorizationMfaService } from './services/authorization-mfa/authorization-mfa.service.js';
import { AuthorizationPasskeyService } from './services/authorization-passkey/authorization-passkey.service.js';
import { MfaCodeService } from './services/mfa-code/mfa-code.service.js';
import { AuthorizationMfaController } from './controllers/authorization-mfa/authorization-mfa.controller.js';
import { AuthorizationPasskeyController } from './controllers/authorization-passkey/authorization-passkey.controller.js';
import { AuthorizationMagicLinkController } from './controllers/authorization-magic-link/authorization-magic-link.controller.js';
import { AuthorizationMagicLinkService } from './services/authorization-magic-link/authorization-magic-link.service.js';
import { MagicLinkSentRedirector } from './redirections/magic-link-sent/magic-link-sent.redirector.js';
import { MagicLinkRequestedListener } from './listeners/magic-link-requested.listener.js';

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
    // Only MfaService and PasskeyService are used, as checkers: never its global guard
    AuthenticationModule.forRootAsync({
      globalGuard: false,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        authenticationOptions(
          config.getOrThrow<SystemConfig>('system'),
          config.getOrThrow<MfaConfig>('mfa'),
          config.getOrThrow<PasskeyConfig>('passkey'),
        ),
    }),
  ],
  providers: [
    AuthService,
    HashEncryptService,
    WebGuard,
    IntendManagerService,
    JwtTokenManagerService,
    TokenRequestService,
    TokenIssuerService,
    TokenResponseService,
    LogoutService,
    TokenCookiesService,
    TokenLifetimeWarningService,
    AuthorizationCompletionService,
    AuthorizationRequestService,
    AuthorizationLoginService,
    AuthorizationRedirector,
    ImplicitPasswordGrantType,
    ClientIdExistsValidator,
    RedirectUriRegisteredValidator,
    AuthorizationCodeGrantType,
    RefreshTokenGrantType,
    PasswordRedirector,
    MagicLinkSentRedirector,
    AuthorizationMagicLinkService,
    MagicLinkRequestedListener,
    RestartLoginRedirector,
    DatabaseMfaStore,
    DatabasePasskeyStore,
    UnusedSessionStore,
    AuthorizationSignInService,
    AuthorizationMfaService,
    AuthorizationPasskeyService,
    MfaCodeService,
  ],
  controllers: [
    OauthController,
    AuthorizationController,
    AuthorizationMfaController,
    AuthorizationPasskeyController,
    AuthorizationMagicLinkController,
  ],
  exports: [
    AuthService,
    HashEncryptService,
    TokenCookiesService,
    MfaCodeService,
  ],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(NoStoreMiddleware)
      .forRoutes({ path: 'oauth/token', method: RequestMethod.ALL });
  }
}
