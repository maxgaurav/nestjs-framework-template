import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Seeder, SeederConstruct } from '../../seeders/seeder.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';

export interface ToSeedActions {
  all: boolean;
}

const AllowedKeys: (keyof ToSeedActions)[] = ['all'];

const InputSeedersMapping: Record<keyof ToSeedActions, SeederConstruct[]> = {
  all: [],
};

@Injectable()
export class SeederService {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly log: Logger,
    private readonly transactions: TransactionProviderService,
  ) {}

  static SeedMaps: SeederConstruct[] = [];

  public async seed(inputs: ToSeedActions) {
    this.attachSeedersAsPerInputs(inputs);
    for (const seeder of SeederService.SeedMaps) {
      this.log.log(`Seeding for ${seeder.name}`, 'Seeder');
      const seederInstance = this.moduleRef.get<Seeder>(seeder);
      // One managed transaction per seeder: it uses repositories, and its writes are flushed and
      // committed together (or not at all)
      await this.transactions.createManaged(() => seederInstance.seed());
      this.log.log(`Seeding completed for ${seeder.name}`, 'Seeder');
    }
  }

  protected attachSeedersAsPerInputs(inputs: ToSeedActions) {
    for (const [key, value] of Object.entries(inputs) as [
      keyof ToSeedActions,
      boolean,
    ][]) {
      if (!AllowedKeys.includes(key)) {
        continue;
      }

      this.log.debug(`The value for input ${key} is ${value}`, 'Seeder');
      if (value) {
        this.log.debug(
          `since value for input ${key} is ${value} hence adding following seeders ${InputSeedersMapping[
            key
          ]
            .map((seeder) => seeder.name)
            .join(',')}`,
          'Seeder',
        );
        SeederService.SeedMaps.push(...InputSeedersMapping[key]);
      }
    }
  }
}
