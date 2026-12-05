import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Req,
  Session as SessionDecorator,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SignInExpiredFilter } from '../../filters/sign-in-expired/sign-in-expired.filter.js';
import type { Request } from 'express';
import type { Session, SessionData } from 'express-session';
import { SessionErrorValidationInterceptor } from '../../../session-manager/interceptors/session-error-validation/session-error-validation.interceptor.js';
import { OldInputsInterceptor } from '../../../session-manager/interceptors/old-inputs/old-inputs.interceptor.js';
import { RedirectGenerator } from '../../../common/decorators/redirect-generator.decorator.js';
import { AuthorizationRedirector } from '../../redirections/authorization/authorization.redirector.js';
import { RedirectRouteInterceptor } from '../../../common/interceptors/redirect-route/redirect-route.interceptor.js';
import { MapUserToSessionInterceptor } from '../../interceptors/map-user-to-session/map-user-to-session.interceptor.js';
import { AuthorizationPasskeyService } from '../../services/authorization-passkey/authorization-passkey.service.js';
import { PasskeySignInDto } from '../../dtos/passkey-sign-in.dto.js';
import type { AuthorizationOutcome } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

/**
 * "Sign in with a passkey" on the authorization page (`public/js/passkey-sign-in.js`). No
 * TransactionInterceptor: the challenge is consumed (and the counter moved) at once, whatever
 * happens next; issuing the code runs in its own managed transaction.
 */
@ApiExcludeController()
@UseFilters(SignInExpiredFilter)
@Controller('oauth/authorization/passkey')
export class AuthorizationPasskeyController {
  constructor(private readonly passkeyStep: AuthorizationPasskeyService) {}

  /** For `navigator.credentials.get()`; sets the cookie the challenge is bound to */
  @Header('Cache-Control', 'no-store')
  @Get('options')
  public options(@SessionDecorator() session: Session & Partial<SessionData>) {
    return this.passkeyStep.options(session);
  }

  @RedirectGenerator(AuthorizationRedirector)
  @UseInterceptors(
    RedirectRouteInterceptor,
    SessionErrorValidationInterceptor,
    OldInputsInterceptor,
    MapUserToSessionInterceptor,
  )
  @Post()
  public signIn(
    @Body() { credential }: PasskeySignInDto,
    @Req() request: Request,
    @SessionDecorator() session: Session & Partial<SessionData>,
  ): Promise<AuthorizationOutcome> {
    return this.passkeyStep.verify(session, request, credential);
  }
}
