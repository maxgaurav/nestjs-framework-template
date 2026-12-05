import { ImplicitPasswordGrantType } from './implicit-password.grant-type.js';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from '../../services/auth/auth.service.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { MfaService } from '@nestjs/authentication';

describe('ImplicitPasswordGrantType', () => {
  let service: ImplicitPasswordGrantType;

  const authService: AuthService = {} as AuthService;
  const clientRepo: ClientRepository = {} as ClientRepository;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImplicitPasswordGrantType,
        {
          provide: ClientRepository,
          useValue: clientRepo,
        },
        {
          provide: AuthService,
          useValue: authService,
        },
        { provide: MfaService, useValue: {} },
      ],
    }).compile();

    service = await module.resolve<ImplicitPasswordGrantType>(
      ImplicitPasswordGrantType,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
