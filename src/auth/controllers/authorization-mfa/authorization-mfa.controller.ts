import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Render,
  Session as SessionDecorator,
  UseGuards,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SignInExpiredFilter } from '../../filters/sign-in-expired/sign-in-expired.filter.js';
import type { Session, SessionData } from 'express-session';
import { PendingMfaGuard } from '../../guards/pending-mfa/pending-mfa.guard.js';
import { SessionErrorValidationInterceptor } from '../../../session-manager/interceptors/session-error-validation/session-error-validation.interceptor.js';
import { OldInputsInterceptor } from '../../../session-manager/interceptors/old-inputs/old-inputs.interceptor.js';
import { RedirectGenerator } from '../../../common/decorators/redirect-generator.decorator.js';
import { AuthorizationRedirector } from '../../redirections/authorization/authorization.redirector.js';
import { RedirectRouteInterceptor } from '../../../common/interceptors/redirect-route/redirect-route.interceptor.js';
import { MapUserToSessionInterceptor } from '../../interceptors/map-user-to-session/map-user-to-session.interceptor.js';
import { AuthorizationMfaService } from '../../services/authorization-mfa/authorization-mfa.service.js';
import { MfaCodeDto } from '../../dtos/mfa-code.dto.js';
import type { AuthorizationOutcome } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

/**
 * The second factor on the authorization page. No TransactionInterceptor: a refused code's
 * failure must stay recorded (the lockout counts it) although the request fails; issuing the
 * code runs in its own managed transaction.
 */
@ApiExcludeController()
@UseFilters(SignInExpiredFilter)
@UseGuards(PendingMfaGuard)
@Controller('oauth/authorization/mfa')
export class AuthorizationMfaController {
  constructor(private readonly mfaStep: AuthorizationMfaService) {}

  @Header('Cache-Control', 'no-store')
  @UseInterceptors(SessionErrorValidationInterceptor, OldInputsInterceptor)
  @Render('authorization/mfa')
  @Get()
  public show(@SessionDecorator() session: Session & Partial<SessionData>) {
    return this.mfaStep.page(session);
  }

  @RedirectGenerator(AuthorizationRedirector)
  @UseInterceptors(
    RedirectRouteInterceptor,
    SessionErrorValidationInterceptor,
    OldInputsInterceptor,
    MapUserToSessionInterceptor,
  )
  @Post()
  public verify(
    @Body() { code }: MfaCodeDto,
    @SessionDecorator() session: Session & Partial<SessionData>,
  ): Promise<AuthorizationOutcome> {
    return this.mfaStep.verify(session, code);
  }

  /** Confirms the authenticator set up on the page, then shows the recovery codes once */
  @Header('Cache-Control', 'no-store')
  @Render('authorization/recovery-codes')
  @HttpCode(HttpStatus.OK)
  @Post('setup')
  public async confirmSetup(
    @Body() { code }: MfaCodeDto,
    @SessionDecorator() session: Session & Partial<SessionData>,
  ) {
    return { codes: await this.mfaStep.confirmSetup(session, code) };
  }

  @RedirectGenerator(AuthorizationRedirector)
  @UseInterceptors(RedirectRouteInterceptor, MapUserToSessionInterceptor)
  @Post('continue')
  public continueAfterSetup(
    @SessionDecorator() session: Session & Partial<SessionData>,
  ): Promise<AuthorizationOutcome> {
    return this.mfaStep.continueAfterSetup(session);
  }
}
