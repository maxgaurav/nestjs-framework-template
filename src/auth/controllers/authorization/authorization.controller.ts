import { AuthorizationSignIn } from '../../decorators/authorization-sign-in.decorator.js';
import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Render,
  UseGuards,
  UseInterceptors,
  Session as SessionDecorator,
  Header,
  UseFilters,
} from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { LOGIN_ONLY } from '../../rate-limits/sign-in-throttlers.js';
import { SessionErrorValidationInterceptor } from '../../../session-manager/interceptors/session-error-validation/session-error-validation.interceptor.js';
import { OldInputsInterceptor } from '../../../session-manager/interceptors/old-inputs/old-inputs.interceptor.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import { AuthorizationRequestErrorFilter } from '../../filters/authorization-request-error/authorization-request-error.filter.js';
import { AuthorizationDto } from '../../dtos/authorization.dto.js';
import { AuthorizationRedirectErrorFilter } from '../../filters/authorization-redirect-error/authorization-redirect-error.filter.js';
import { AuthorizationRequestService } from '../../services/authorization-request/authorization-request.service.js';
import { RedirectGenerator } from '../../../common/decorators/redirect-generator.decorator.js';
import { AuthorizationRedirector } from '../../redirections/authorization/authorization.redirector.js';
import { AuthorizationGuard } from '../../guards/authorization/authorization.guard.js';
import { RedirectRouteInterceptor } from '../../../common/interceptors/redirect-route/redirect-route.interceptor.js';
import { UserEntity } from '../../../databases/entities/user.entity.js';
import { HashEncryptService } from '../../services/hash-encrypt/hash-encrypt.service.js';
import {
  AuthorizationSignInService,
  type AuthorizationOutcome,
} from '../../services/authorization-sign-in/authorization-sign-in.service.js';
import { ApiExcludeController } from '@nestjs/swagger';
import { PasswordDto } from '../../dtos/password.dto.js';
import { randomUUID } from 'node:crypto';
import { PasswordRedirector } from '../../redirections/password/password.redirector.js';
import type { Session, SessionData } from 'express-session';
import { CheckShowPasswordGuard } from '../../guards/check-show-password/check-show-password.guard.js';
import { CanRestartLoginGuard } from '../../guards/can-restart-login/can-restart-login.guard.js';
import { RestartLoginRedirector } from '../../redirectors/restart-login/restart-login.redirector.js';
import { AppendFormActionHeaderInterceptor } from '../../interceptors/append-form-action-header/append-form-action-header.interceptor.js';
import { SilentSignInError } from '../../errors/silent-sign-in/silent-sign-in.error.js';
import { SilentSignInFilter } from '../../filters/silent-sign-in/silent-sign-in.filter.js';
import { MapUserToSessionInterceptor } from '../../interceptors/map-user-to-session/map-user-to-session.interceptor.js';

/** The sign-in form must be completed within this time (the form token expires) */
export const AUTHORIZATION_FORM_TOKEN_TTL_MS = 30 * 60 * 1000;

@ApiExcludeController()
@Controller('oauth/authorization')
export class AuthorizationController {
  constructor(
    protected readonly hashEncrypt: HashEncryptService,
    protected readonly authorizationSignIn: AuthorizationSignInService,
    protected readonly authorizationRequests: AuthorizationRequestService,
  ) {}

  @UseFilters(
    AuthorizationRequestErrorFilter,
    AuthorizationRedirectErrorFilter,
    SilentSignInFilter,
  )
  @UseInterceptors(SessionErrorValidationInterceptor, OldInputsInterceptor)
  @Render('authorization/login')
  @Get()
  @LoggingDecorator({
    messageBefore: 'Starting Authorization server with entry login flow',
  })
  public async showLogin(
    @Query() grantContent: AuthorizationDto,
    @SessionDecorator() session: Session & Partial<SessionData>,
  ) {
    // Refusals from here on go back to the client's (now verified) redirect URI
    await this.authorizationRequests.assertAcceptable(grantContent);
    // Read by later steps after redirects (MFA, Google, magic link); cleared when a code is issued
    session.authorizationRequest = {
      request: grantContent,
      createdAt: Date.now(),
    };
    const silent = await this.authorizationSignIn.silentSignIn(
      grantContent,
      session,
    );
    if (silent) {
      throw new SilentSignInError(silent);
    }
    return {
      token: await this.hashEncrypt.encrypt(JSON.stringify(grantContent), {
        ttlMs: AUTHORIZATION_FORM_TOKEN_TTL_MS,
      }),
    };
  }

  @SkipThrottle(LOGIN_ONLY)
  @UseGuards(ThrottlerGuard)
  @RedirectGenerator(PasswordRedirector)
  @UseInterceptors(
    RedirectRouteInterceptor,
    SessionErrorValidationInterceptor,
    OldInputsInterceptor,
  )
  @Post('password')
  @LoggingDecorator({
    messageBefore:
      'Starting Authorization flow for email password login flow and registering token for get page',
  })
  public async registerEmailForPasswordFlow(
    @Body() passwordDto: PasswordDto,
    @SessionDecorator() session: Session & Partial<SessionData>,
  ) {
    const passwordId = randomUUID();
    session.passwordContent = { ...passwordDto, passwordId };
    await new Promise((res) => session.save(() => res(true)));
    return session.passwordContent;
  }

  @Header('Cache-Control', 'no-cache, no-store, must-revalidate')
  @UseGuards(CheckShowPasswordGuard)
  @UseInterceptors(
    SessionErrorValidationInterceptor,
    OldInputsInterceptor,
    AppendFormActionHeaderInterceptor,
  )
  @Get('password')
  @Render('authorization/password')
  @LoggingDecorator({
    messageBefore: 'Rendering password screen for login flow',
  })
  public showPassword() {
    return {};
  }

  @RedirectGenerator(RestartLoginRedirector)
  @UseGuards(CanRestartLoginGuard)
  @UseInterceptors(
    RedirectRouteInterceptor,
    SessionErrorValidationInterceptor,
    OldInputsInterceptor,
  )
  @Get('restart-login')
  @LoggingDecorator({
    messageBefore:
      'Oauth2: Clearing password form state and redirecting back to login for restart process',
  })
  public restartLoginFlow(
    @SessionDecorator() session: Session & Partial<SessionData>,
  ) {
    const passwordContent = session.passwordContent;
    session.passwordContent = undefined;

    return passwordContent;
  }

  @RedirectGenerator(AuthorizationRedirector)
  @SkipThrottle(LOGIN_ONLY)
  @UseGuards(ThrottlerGuard, AuthorizationGuard)
  @UseInterceptors(
    RedirectRouteInterceptor,
    SessionErrorValidationInterceptor,
    OldInputsInterceptor,
    MapUserToSessionInterceptor,
  )
  @Post('login')
  @LoggingDecorator({
    messageBefore:
      'Oauth2: Starting to generate the authorization challenge against the grant type',
    messageAfter:
      'Oauth2: Authorization successful for credentials and grant type. Redirecting back with redirect url',
  })
  public processLoginAttempt(
    @AuthorizationSignIn()
    {
      user,
      authorization,
    }: {
      user: UserEntity;
      authorization: AuthorizationDto;
    },
    @SessionDecorator() session: Session & Partial<SessionData>,
  ): Promise<AuthorizationOutcome> {
    // The code, or the MFA step first when the user or the client needs it
    return this.authorizationSignIn.signedIn(user, authorization, session, {
      secondFactor: false,
    });
  }
}
