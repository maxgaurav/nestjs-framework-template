import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Render,
  Session as SessionDecorator,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { Session, SessionData } from 'express-session';
import { LOGIN_ONLY } from '../../rate-limits/sign-in-throttlers.js';
import { SignInExpiredFilter } from '../../filters/sign-in-expired/sign-in-expired.filter.js';
import { SessionErrorValidationInterceptor } from '../../../session-manager/interceptors/session-error-validation/session-error-validation.interceptor.js';
import { OldInputsInterceptor } from '../../../session-manager/interceptors/old-inputs/old-inputs.interceptor.js';
import { RedirectGenerator } from '../../../common/decorators/redirect-generator.decorator.js';
import { RedirectRouteInterceptor } from '../../../common/interceptors/redirect-route/redirect-route.interceptor.js';
import { AuthorizationRedirector } from '../../redirections/authorization/authorization.redirector.js';
import { MagicLinkSentRedirector } from '../../redirections/magic-link-sent/magic-link-sent.redirector.js';
import { MapUserToSessionInterceptor } from '../../interceptors/map-user-to-session/map-user-to-session.interceptor.js';
import { AuthorizationMagicLinkService } from '../../services/authorization-magic-link/authorization-magic-link.service.js';
import { MagicLinkRequestDto } from '../../dtos/magic-link-request.dto.js';
import type { AuthorizationOutcome } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

/**
 * "Email me a sign-in link" on the authorization page. Asking writes the link in its own managed
 * transaction and mails it after the commit; opening it ends like every first factor
 * (`AuthorizationSignInService.signedIn`).
 */
@ApiExcludeController()
@UseFilters(SignInExpiredFilter)
@Controller('oauth/authorization/magic-link')
export class AuthorizationMagicLinkController {
  constructor(private readonly magicLinks: AuthorizationMagicLinkService) {}

  @SkipThrottle(LOGIN_ONLY)
  @UseGuards(ThrottlerGuard)
  @RedirectGenerator(MagicLinkSentRedirector)
  @UseInterceptors(
    RedirectRouteInterceptor,
    SessionErrorValidationInterceptor,
    OldInputsInterceptor,
  )
  @Post()
  public async request(
    @Body() { email }: MagicLinkRequestDto,
    @SessionDecorator() session: Session & Partial<SessionData>,
  ): Promise<true> {
    await this.magicLinks.request(session, email);
    return true;
  }

  @Header('Cache-Control', 'no-store')
  @Render('authorization/magic-link-sent')
  @Get()
  public sent(@SessionDecorator() session: Session & Partial<SessionData>) {
    return { email: this.magicLinks.pendingEmail(session) };
  }

  @RedirectGenerator(AuthorizationRedirector)
  @UseInterceptors(RedirectRouteInterceptor, MapUserToSessionInterceptor)
  @Get(':token')
  public open(
    @Param('token') token: string,
    @SessionDecorator() session: Session & Partial<SessionData>,
  ): Promise<AuthorizationOutcome> {
    return this.magicLinks.consume(session, token);
  }
}
