import { Test, TestingModule } from '@nestjs/testing';
import { AuthorizationChallengeRepository } from './authorization-challenge.repository.js';
import { getModelToken } from '@nestjs/sequelize';
import { AuthorizationChallengeModel } from '../../databases/models/oauth/authorization-challenge.model.js';
import { TransactionProviderService } from '../../transaction-manager/services/transaction-provider/transaction-provider.service.js';

describe('AuthorizationChallengeRepository', () => {
  let service: AuthorizationChallengeRepository;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthorizationChallengeRepository,
        {
          provide: getModelToken(AuthorizationChallengeModel),
          useValue: {},
        },
        {
          provide: TransactionProviderService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<AuthorizationChallengeRepository>(
      AuthorizationChallengeRepository,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
