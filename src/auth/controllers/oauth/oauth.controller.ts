import { TokenGrant } from '../../decorators/token-grant.decorator.js';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { TOKEN_ONLY } from '../../rate-limits/sign-in-throttlers.js';
import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { OAuthErrorFilter } from '../../filters/oauth-error/oauth-error.filter.js';
import { LoginAccessTokenGuard } from '../../guards/login-access-token/login-access-token.guard.js';
import {
  type BearerTokenResult,
  type CookieTokenResult,
  TokenResponseService,
} from '../../services/token-response/token-response.service.js';
import { LogoutService } from '../../services/logout/logout.service.js';
import { LogoutQueryDto } from '../../dtos/logout-query.dto.js';
import { AccessTokenGuard } from '../../guards/access-token/access-token.guard.js';
import type { AccessTokenEntity } from '../../../databases/entities/oauth/access-token.entity.js';
import type { Request, Response } from 'express';
import { TokenIssuerService } from '../../services/token-issuer/token-issuer.service.js';
import { TransactionInterceptor } from '../../../transaction-manager/interceptors/transaction/transaction.interceptor.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';

class BearerTokenResponse implements BearerTokenResult {
  @ApiProperty()
  public access_token!: string;

  @ApiProperty({ enum: ['Bearer'] })
  public token_type!: 'Bearer';

  @ApiPropertyOptional({
    description:
      'Seconds until the access token expires; left out when it never does',
  })
  public expires_in?: number;

  @ApiProperty()
  public refresh_token!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'The access token expiry as a date; null when it never does',
  })
  public expires_at!: Date | null;

  @ApiProperty({
    enum: ['Bearer'],
    deprecated: true,
    description: 'Same as token_type',
  })
  public type!: 'Bearer';
}

class OAuthErrorResponse {
  @ApiProperty({
    enum: [
      'invalid_request',
      'invalid_client',
      'invalid_grant',
      'unauthorized_client',
      'unsupported_grant_type',
    ],
  })
  public error!: string;

  @ApiProperty()
  public error_description!: string;
}

@Controller('oauth')
export class OauthController {
  constructor(
    private tokenIssuer: TokenIssuerService,
    private tokenResponses: TokenResponseService,
    private logoutService: LogoutService,
  ) {}

  /**
   * The token endpoint (RFC 6749 §3.2): JSON or form-urlencoded; the client authenticates with
   * HTTP Basic or in the body. Answers 200 with the token pair.
   */
  @ApiConsumes('application/x-www-form-urlencoded', 'application/json')
  @ApiBody({ type: AccessTokenDto })
  @ApiOkResponse({ type: BearerTokenResponse })
  @ApiBadRequestResponse({
    type: OAuthErrorResponse,
    description:
      'RFC 6749 §5.2 error (the deprecated password grant answers 422)',
  })
  @ApiUnauthorizedResponse({
    type: OAuthErrorResponse,
    description: 'invalid_client',
  })
  @UseFilters(OAuthErrorFilter)
  @UseInterceptors(TransactionInterceptor)
  @SkipThrottle(TOKEN_ONLY)
  @UseGuards(ThrottlerGuard, LoginAccessTokenGuard)
  @HttpCode(HttpStatus.OK)
  @Post('token')
  @LoggingDecorator({
    messageBefore:
      'Oauth2: Generating access token and refresh token for grant type',
    messageAfter: 'Oauth2: Generated tokens and returning response',
  })
  public async token(
    @TokenGrant() grant: GrantTypeResult,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<BearerTokenResult | CookieTokenResult> {
    // A refresh rotates the presented token; any other grant starts a new token family
    const pair = await this.tokenIssuer.forGrant(grant);
    return this.tokenResponses.respond(grant, pair, request, response);
  }

  /**
   * Signs out of this app (the token family the request authenticated with), or everywhere.
   * A cookie client's cookies are cleared. Authenticates like any API route.
   */
  @ApiNoContentResponse()
  @UseGuards(AccessTokenGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  public logout(
    @Query() query: LogoutQueryDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    return this.logoutService.logout(
      request.accessToken as AccessTokenEntity,
      request.cookieClient ?? null,
      query.everywhere === '1',
      response,
    );
  }
}
