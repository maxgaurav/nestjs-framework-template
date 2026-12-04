import { TransactionInterceptor } from './transaction.interceptor.js';
import { firstValueFrom, of } from 'rxjs';
import { Test, TestingModule } from '@nestjs/testing';
import { TransactionProviderService } from '../../services/transaction-provider/transaction-provider.service.js';

describe('TransactionInterceptor', () => {
  let interceptor: TransactionInterceptor;
  let module: TestingModule;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        TransactionInterceptor,
        {
          provide: TransactionProviderService,
          useValue: {
            createManaged: () => null,
          },
        },
      ],
    }).compile();

    interceptor = module.get<TransactionInterceptor>(TransactionInterceptor);
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  it('runs the handler inside a managed transaction', async () => {
    const context = {};
    const transactionManager = module.get<TransactionProviderService>(
      TransactionProviderService,
    );
    let callbackCalled = false;

    const transactionSpy = vi
      .spyOn(transactionManager, 'createManaged')
      .mockImplementation((callback: (value: any) => any) => {
        callbackCalled = true;
        return callback(undefined);
      });

    const nextHandler = {
      handle: () => of(true),
    };

    const result = await firstValueFrom(
      interceptor.intercept(context as any, nextHandler),
    );

    expect(result).toEqual(true);
    expect(transactionSpy).toHaveBeenCalled();
    expect(callbackCalled).toEqual(true);
  });
});
