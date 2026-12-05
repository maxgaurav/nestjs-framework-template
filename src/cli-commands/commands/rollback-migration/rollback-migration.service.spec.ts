import { Test, TestingModule } from '@nestjs/testing';
import { RollbackMigrationService } from './rollback-migration.service.js';
import { MigratorService } from '../../services/migrator/migrator.service.js';

describe('RollbackMigrationService', () => {
  let service: RollbackMigrationService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RollbackMigrationService,
        { provide: MigratorService, useValue: {} },
      ],
    }).compile();

    service = module.get<RollbackMigrationService>(RollbackMigrationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
