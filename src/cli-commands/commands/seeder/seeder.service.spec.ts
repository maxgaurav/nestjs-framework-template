import { Test, TestingModule } from '@nestjs/testing';
import { SeederService } from './seeder.service.js';
import { ModuleRef } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';

describe('SeederService', () => {
  let service: SeederService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeederService,
        {
          provide: ModuleRef,
          useValue: {},
        },
        {
          provide: Logger,
          useValue: console,
        },
        { provide: TransactionProviderService, useValue: {} },
      ],
    }).compile();

    service = module.get<SeederService>(SeederService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
