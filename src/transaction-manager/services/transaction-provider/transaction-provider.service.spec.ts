import { Test, TestingModule } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/postgresql';
import { TransactionProviderService } from './transaction-provider.service.js';

// Transactions, savepoints and after-commit callbacks are covered end to end
// (test/transaction/transaction.e2e-spec.ts)
describe('TransactionProviderService', () => {
  let service: TransactionProviderService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionProviderService,
        { provide: EntityManager, useValue: {} },
      ],
    }).compile();

    service = module.get(TransactionProviderService);
  });

  it('has no managed scope outside createManaged', () => {
    expect(service.currentScope()).toBeUndefined();
  });
});
