import { Test, TestingModule } from '@nestjs/testing';
import { RunMigrationService } from './run-migration.service.js';
import { MigratorService } from '../../services/migrator/migrator.service.js';

describe('RunMigrationService', () => {
  let service: RunMigrationService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RunMigrationService,
        { provide: MigratorService, useValue: {} },
      ],
    }).compile();

    service = module.get<RunMigrationService>(RunMigrationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
