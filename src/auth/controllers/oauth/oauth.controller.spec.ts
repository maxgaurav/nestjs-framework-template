import { LoginAccessTokenGuard } from '../../guards/login-access-token/login-access-token.guard.js';
import { ThrottlerGuard } from '@nestjs/throttler';
import { vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { OauthController } from './oauth.controller.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import { RefreshTokenRepository } from '../../../repositories/refresh-token/refresh-token.repository.js';
import { AuthService } from '../../services/auth/auth.service.js';
import { UserEntity } from '../../../databases/entities/user.entity.js';
import { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';
import { AccessTokenEntity } from '../../../databases/entities/oauth/access-token.entity.js';
import { RefreshTokenEntity } from '../../../databases/entities/oauth/refresh-token.entity.js';
import { ConfigService } from '@nestjs/config';
import { HashEncryptService } from '../../services/hash-encrypt/hash-encrypt.service.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';

describe('OauthController', () => {
  let controller: OauthController;

  const accessTokenRepo: AccessTokenRepository = {
    createFor: (value: any) => value,
  } as any;
  const refreshTokenRepo: RefreshTokenRepository = {
    createFor: (value: any) => value,
    rotate: (value: any) => value,
  } as any;
  const authService: AuthService = {
    createBearerToken: (value: any) => value,
  } as any;

  const configService: ConfigService = {
    get: (value: any) => value,
    getOrThrow: (value: any) => value,
  } as any;

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OauthController],
      providers: [
        {
          provide: TransactionProviderService,
          useValue: {},
        },
        {
          provide: RefreshTokenRepository,
          useValue: refreshTokenRepo,
        },
        {
          provide: AccessTokenRepository,
          useValue: accessTokenRepo,
        },
        {
          provide: AuthService,
          useValue: authService,
        },
        {
          provide: ConfigService,
          useValue: configService,
        },
        {
          provide: HashEncryptService,
          useValue: {},
        },
        {
          provide: AuthorizationChallengeRepository,
          useValue: {},
        },
      ],
    })
      // Rate limits are covered end to end (test/auth/rate-limit.e2e-spec.ts)
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      // Sign-in guards are covered end to end
      .overrideGuard(LoginAccessTokenGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<OauthController>(OauthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should login user by generating tokens', async () => {
    const user: UserEntity = { id: 1 } as any;
    const client: ClientEntity = { id: 'client' } as any;
    const authContent = { user, client };
    const accessToken: AccessTokenEntity = { id: 'token' } as any;
    const refreshToken: RefreshTokenEntity = { id: 'refresh' } as any;

    const createAccessTokenSpy = vi
      .spyOn(accessTokenRepo, 'createFor')
      .mockReturnValue(accessToken);

    const createRefreshTokenSpy = vi
      .spyOn(refreshTokenRepo, 'createFor')
      .mockReturnValue(refreshToken);

    const createBearerSpy = vi
      .spyOn(authService, 'createBearerToken')
      .mockImplementation((token) =>
        Promise.resolve(
          token === accessToken ? 'accessBearer' : 'refreshBearer',
        ),
      );

    const getAccessDateSpy = vi
      .spyOn(controller, 'accessTokenExpiration')
      .mockReturnValue(null);
    const getRefreshDateSpy = vi
      .spyOn(controller, 'refreshTokenExpiration')
      .mockReturnValue(null);

    expect(await controller.token(authContent)).toEqual({
      type: 'Bearer',
      expires_at: null,
      access_token: 'accessBearer',
      refresh_token: 'refreshBearer',
    });

    expect(createAccessTokenSpy).toHaveBeenCalledWith(client, user, null);
    expect(createRefreshTokenSpy).toHaveBeenCalledWith(accessToken, null);
    expect(createBearerSpy).toHaveBeenCalledWith(accessToken);
    expect(createBearerSpy).toHaveBeenCalledWith(refreshToken);
    expect(getAccessDateSpy).toHaveBeenCalled();
    expect(getRefreshDateSpy).toHaveBeenCalled();
  });

  it('should return null when expiration time for access token is null', () => {
    const getSpy = vi
      .spyOn(configService, 'getOrThrow')
      .mockReturnValue({ expirationTimeAccessToken: null });

    expect(controller.accessTokenExpiration()).toEqual(null);
    expect(getSpy).toHaveBeenCalledWith('jwt');
  });

  it('should return date with time extended by expiration time for access token', () => {
    vi.setSystemTime(new Date('2021-01-01 00:00:00'));
    const getSpy = vi
      .spyOn(configService, 'getOrThrow')
      .mockReturnValue({ expirationTimeAccessToken: 30000 });

    const expectedDate = new Date(Date.now() + 30000);

    const expirationDate = controller.accessTokenExpiration();
    expect(expirationDate?.getTime()).toEqual(expectedDate.getTime());
    expect(getSpy).toHaveBeenCalledWith('jwt');
  });

  it('should return null when expiration time for refresh token is null', () => {
    const getSpy = vi
      .spyOn(configService, 'getOrThrow')
      .mockReturnValue({ expirationTimeRefreshToken: null });

    expect(controller.refreshTokenExpiration()).toEqual(null);
    expect(getSpy).toHaveBeenCalledWith('jwt');
  });

  it('should return date with time extended by expiration time for refresh token', () => {
    vi.setSystemTime(new Date('2021-01-01 00:00:00'));
    const getSpy = vi
      .spyOn(configService, 'getOrThrow')
      .mockReturnValue({ expirationTimeRefreshToken: 30000 });

    const expectedDate = new Date(Date.now() + 30000);

    const expirationDate = controller.refreshTokenExpiration();
    expect(expirationDate?.getTime()).toEqual(expectedDate.getTime());
    expect(getSpy).toHaveBeenCalledWith('jwt');
  });
});
