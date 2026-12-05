import { TokenGrant } from '../../decorators/token-grant.decorator.js';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { TOKEN_ONLY } from '../../rate-limits/sign-in-throttlers.js';
import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { OAuthErrorFilter } from '../../filters/oauth-error/oauth-error.filter.js';
import { LoginAccessTokenGuard } from '../../guards/login-access-token/login-access-token.guard.js';
import { AuthService } from '../../services/auth/auth.service.js';
import { TokenIssuerService } from '../../services/token-issuer/token-issuer.service.js';
import { TransactionInterceptor } from '../../../transaction-manager/interceptors/transaction/transaction.interceptor.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';

export interface BearerTokenResult {
  access_token: string;
  token_type: 'Bearer';
  /** Seconds until the access token expires; left out when it never does */
  expires_in?: number;
  refresh_token: string;
  /** The access token's expiry as a date; `null` when it never expires */
  expires_at: Date | string | null;
  /** Same as `token_type` */
  type: 'Bearer';
}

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
    private authService: AuthService,
    private tokenIssuer: TokenIssuerService,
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
  ): Promise<BearerTokenResult> {
    // A refresh rotates the presented token; any other grant starts a new token family
    const { accessToken, refreshToken } =
      await this.tokenIssuer.forGrant(grant);
    const expiresAt = accessToken.expires_at;

    return {
      access_token: await this.authService.createBearerToken(accessToken),
      token_type: 'Bearer',
      ...(expiresAt === null
        ? {}
        : {
            expires_in: Math.max(
              0,
              Math.round((expiresAt.getTime() - Date.now()) / 1000),
            ),
          }),
      refresh_token: await this.authService.createBearerToken(refreshToken),
      expires_at: expiresAt,
      type: 'Bearer',
    };
  }
}
