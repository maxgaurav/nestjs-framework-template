import { AuthorizationLoginService } from './authorization-login.service.js';
import { Test, TestingModule } from '@nestjs/testing';
import { HashEncryptService } from '../hash-encrypt/hash-encrypt.service.js';
import { AuthService } from '../auth/auth.service.js';

describe('AuthorizationLoginService', () => {
  let service: AuthorizationLoginService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthorizationLoginService,
        {
          provide: HashEncryptService,
          useValue: {},
        },
        {
          provide: AuthService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<AuthorizationLoginService>(AuthorizationLoginService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
