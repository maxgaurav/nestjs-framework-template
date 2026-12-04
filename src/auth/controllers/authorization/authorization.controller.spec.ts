import { ThrottlerGuard } from '@nestjs/throttler';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AUTHORIZATION_FORM_TOKEN_TTL_MS,
  AuthorizationController,
} from './authorization.controller.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { HashEncryptService } from '../../services/hash-encrypt/hash-encrypt.service.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { AuthorizationDto } from '../../dtos/authorization.dto.js';
import { UserModel } from '../../../databases/models/user.model.js';
import { GrantTypes } from '../../grant-types/grant-type-implementation.js';
import { AuthorizationChallengeModel } from '../../../databases/models/oauth/authorization-challenge.model.js';
import { AuthService } from '../../services/auth/auth.service.js';

describe('AuthorizationController', () => {
  let controller: AuthorizationController;
  let module: TestingModule;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      controllers: [AuthorizationController],
      providers: [
        {
          provide: TransactionProviderService,
          useValue: {},
        },
        HashEncryptService,
        {
          provide: ConfigService,
          useValue: {},
        },
        {
          provide: AuthService,
          useValue: {},
        },
        {
          provide: AuthorizationChallengeRepository,
          useValue: {
            createWithPkceCodeChallenge: () => Promise.resolve(true),
            createForAuthorizationCode: () => Promise.resolve(true),
          },
        },
      ],
    })
      // Rate limits are covered end to end (test/auth/rate-limit.e2e-spec.ts)
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthorizationController>(AuthorizationController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should show login form using encrypted token', async () => {
    const token = plainToInstance(AuthorizationDto, {});
    const hashEncryptService = module.get(HashEncryptService);
    const encryptSpy = vi
      .spyOn(hashEncryptService, 'encrypt')
      .mockReturnValue(Promise.resolve('sample'));

    expect(await controller.showLogin(token)).toEqual({ token: 'sample' });
    expect(encryptSpy).toHaveBeenCalledWith(JSON.stringify(token), {
      ttlMs: AUTHORIZATION_FORM_TOKEN_TTL_MS,
    });
  });

  it('should verify pkce challenge for pkce grant type', async () => {
    const user = {
      id: 1,
    } as UserModel;
    const authorizationDto = new AuthorizationDto();
    authorizationDto.grant_type = GrantTypes.PKCE;
    authorizationDto.code_challenge = Math.random().toString(32).substring(7);
    authorizationDto.algorithm = 'sha512';
    authorizationDto.client_id = Math.random().toString(32).substring(7);

    const authorization = {} as AuthorizationChallengeModel;
    authorization.id = Math.random().toString(32).substring(7);
    const transaction = undefined;

    const repo = module.get(AuthorizationChallengeRepository);
    const createChallengeSpy = vi
      .spyOn(repo, 'createWithPkceCodeChallenge')
      .mockReturnValue(Promise.resolve(authorization));

    expect(
      await controller.processLoginAttempt(
        { user, authorization: authorizationDto },
        transaction,
      ),
    ).toEqual(authorization);

    expect(createChallengeSpy).toHaveBeenCalledWith(
      user,
      authorizationDto.client_id,
      {
        challenge: authorizationDto.code_challenge,
        algorithm: authorizationDto.algorithm,
      },
      transaction,
    );
  });

  it('should verify code for authorization code grant type', async () => {
    const user = {
      id: 1,
    } as UserModel;
    const authorizationDto = new AuthorizationDto();
    authorizationDto.grant_type = GrantTypes.AuthorizationCode;
    authorizationDto.code_challenge = Math.random().toString(32).substring(7);

    const authorization = {} as AuthorizationChallengeModel;
    authorization.id = Math.random().toString(32).substring(7);
    const transaction = undefined;

    const repo = module.get(AuthorizationChallengeRepository);
    const createChallengeSpy = vi
      .spyOn(repo, 'createForAuthorizationCode')
      .mockReturnValue(Promise.resolve(authorization));

    expect(
      await controller.processLoginAttempt(
        { user, authorization: authorizationDto },
        transaction,
      ),
    ).toEqual(authorization);

    expect(createChallengeSpy).toHaveBeenCalledWith(
      user,
      authorizationDto.client_id,
      authorizationDto.redirect_url,
      transaction,
    );
  });
});
