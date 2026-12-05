import { TokenGrant } from '../../decorators/token-grant.decorator.js';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { TOKEN_ONLY } from '../../rate-limits/sign-in-throttlers.js';
import { Controller, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { LoginAccessTokenGuard } from '../../guards/login-access-token/login-access-token.guard.js';
import { AuthService } from '../../services/auth/auth.service.js';
import { TokenIssuerService } from '../../services/token-issuer/token-issuer.service.js';
import { TransactionInterceptor } from '../../../transaction-manager/interceptors/transaction/transaction.interceptor.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';
import { ApiBody, ApiHeader, ApiProperty, ApiResponse } from '@nestjs/swagger';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';

export interface BearerTokenResult {
  expires_at: Date | string | null;
  access_token: string;
  refresh_token: string;
  type: 'Bearer';
}

class BearerTokenResponse implements BearerTokenResult {
  @ApiProperty()
  public access_token!: string;

  @ApiProperty({ nullable: true })
  expires_at!: Date;

  @ApiProperty()
  public refresh_token!: string;

  @ApiProperty()
  public type!: 'Bearer';
}

@Controller('oauth')
export class OauthController {
  constructor(
    private authService: AuthService,
    private tokenIssuer: TokenIssuerService,
  ) {}

  /**
   * Login in user by generating tokens
   * @param user
   */
  @ApiHeader({
    name: 'accept',
    allowEmptyValue: false,
    required: true,
    schema: {
      type: 'string',
      enum: ['application/json'],
    },
  })
  @ApiBody({ type: AccessTokenDto })
  @ApiResponse({
    type: BearerTokenResponse,
    links: {
      requestBody: {
        $ref: '#/components/schemas/AccessTokenDto',
      },
    },
  })
  @UseInterceptors(TransactionInterceptor)
  @SkipThrottle(TOKEN_ONLY)
  @UseGuards(ThrottlerGuard, LoginAccessTokenGuard)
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

    return {
      type: 'Bearer',
      access_token: await this.authService.createBearerToken(accessToken),
      refresh_token: await this.authService.createBearerToken(refreshToken),
      expires_at: accessToken.expires_at,
    };
  }
}
