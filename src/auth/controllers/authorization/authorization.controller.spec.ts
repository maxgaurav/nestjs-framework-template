import { AuthorizationGuard } from '../../guards/authorization/authorization.guard.js';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AUTHORIZATION_FORM_TOKEN_TTL_MS,
  AuthorizationController,
} from './authorization.controller.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { HashEncryptService } from '../../services/hash-encrypt/hash-encrypt.service.js';
import { AuthorizationSignInService } from '../../services/authorization-sign-in/authorization-sign-in.service.js';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { AuthorizationDto } from '../../dtos/authorization.dto.js';
import { AuthorizationRequestService } from '../../services/authorization-request/authorization-request.service.js';
import { AuthService } from '../../services/auth/auth.service.js';
import { AuthorizationRedirector } from '../../redirections/authorization/authorization.redirector.js';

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
          // No signed-in browser: the form is shown (silent login is covered end to end)
          provide: AuthorizationSignInService,
          useValue: { silentSignIn: () => Promise.resolve(null) },
        },
        {
          provide: AuthorizationRedirector,
          useValue: {},
        },
        {
          // The request checks are unit tested on their own and covered end to end
          provide: AuthorizationRequestService,
          useValue: { assertAcceptable: () => Promise.resolve() },
        },
      ],
    })
      // Rate limits are covered end to end (test/auth/rate-limit.e2e-spec.ts)
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      // Sign-in guards are covered end to end
      .overrideGuard(AuthorizationGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthorizationController>(AuthorizationController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('shows the login form with an encrypted token and keeps the request in the session', async () => {
    const token = plainToInstance(AuthorizationDto, {});
    const session = {} as Parameters<AuthorizationController['showLogin']>[1];
    const hashEncryptService = module.get(HashEncryptService);
    const encryptSpy = vi
      .spyOn(hashEncryptService, 'encrypt')
      .mockReturnValue(Promise.resolve('sample'));

    expect(await controller.showLogin(token, session)).toEqual({
      token: 'sample',
    });
    expect(session.authorizationRequest).toEqual({
      request: token,
      createdAt: expect.any(Number),
    });
    expect(encryptSpy).toHaveBeenCalledWith(JSON.stringify(token), {
      ttlMs: AUTHORIZATION_FORM_TOKEN_TTL_MS,
    });
  });
});
