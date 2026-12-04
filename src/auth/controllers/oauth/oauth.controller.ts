import { TokenGrant } from '../../decorators/token-grant.decorator.js';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { TOKEN_ONLY } from '../../rate-limits/sign-in-throttlers.js';
import { Controller, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { LoginAccessTokenGuard } from '../../guards/login-access-token/login-access-token.guard.js';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import { RefreshTokenRepository } from '../../../repositories/refresh-token/refresh-token.repository.js';
import { AuthService } from '../../services/auth/auth.service.js';
import { TransactionInterceptor } from '../../../transaction-manager/interceptors/transaction/transaction.interceptor.js';
import { AccessTokenEntity } from '../../../databases/entities/oauth/access-token.entity.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';
import { RefreshTokenEntity } from '../../../databases/entities/oauth/refresh-token.entity.js';
import { ConfigService } from '@nestjs/config';
import { JwtConfig } from '../../../environment/environment-types.interface.js';
import { ApiBody, ApiHeader, ApiProperty, ApiResponse } from '@nestjs/swagger';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import { HashEncryptService } from '../../services/hash-encrypt/hash-encrypt.service.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';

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
    private accessTokenRepo: AccessTokenRepository,
    private refreshTokenRepo: RefreshTokenRepository,
    private authService: AuthService,
    private configService: ConfigService,
    protected readonly hashEncrypt: HashEncryptService,
    protected readonly authorizationChallengeRepo: AuthorizationChallengeRepository,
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
    const accessTokenExpiration = this.accessTokenExpiration();
    const refreshTokenExpiration = this.refreshTokenExpiration();

    const { accessToken, refreshToken } = grant.refreshToken
      ? // refresh_token grant: rotate (the used pair is revoked, a new pair issued)
        await this.refreshTokenRepo.rotate(
          grant.refreshToken,
          refreshTokenExpiration,
          accessTokenExpiration,
        )
      : this.issue(grant, accessTokenExpiration, refreshTokenExpiration);

    return {
      type: 'Bearer',
      access_token: await this.authService.createBearerToken(accessToken),
      refresh_token: await this.authService.createBearerToken(refreshToken),
      expires_at: accessTokenExpiration,
    };
  }

  /**
   * Issues a fresh access + refresh token pair for the client and user
   */
  protected issue(
    grant: GrantTypeResult,
    accessTokenExpiration: Date | null,
    refreshTokenExpiration: Date | null,
  ): {
    accessToken: AccessTokenEntity;
    refreshToken: RefreshTokenEntity;
  } {
    // Written when the request's transaction commits
    const accessToken = this.accessTokenRepo.createFor(
      grant.client,
      grant.user,
      accessTokenExpiration,
    );
    const refreshToken = this.refreshTokenRepo.createFor(
      accessToken,
      refreshTokenExpiration,
    );
    return { accessToken, refreshToken };
  }

  /**
   * Returns access token expiration time
   */
  public accessTokenExpiration(): Date | null {
    const config: JwtConfig = this.configService.getOrThrow<JwtConfig>('jwt');
    if (!config.expirationTimeAccessToken) {
      return null;
    }

    return new Date(Date.now() + config.expirationTimeAccessToken);
  }

  /**
   * Returns refresh token expiration time
   */
  public refreshTokenExpiration(): Date | null {
    const config: JwtConfig = this.configService.getOrThrow<JwtConfig>('jwt');
    if (!config.expirationTimeRefreshToken) {
      return null;
    }

    return new Date(Date.now() + config.expirationTimeRefreshToken);
  }
}
