import { MapUserToSessionInterceptor } from './map-user-to-session.interceptor.js';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from '../../services/auth/auth.service.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';

describe('MapUserToSessionInterceptor', () => {
  let interceptor: MapUserToSessionInterceptor;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MapUserToSessionInterceptor,
        {
          provide: AuthService,
          useValue: {},
        },
        {
          provide: AuthorizationChallengeRepository,
          useValue: {},
        },
      ],
    }).compile();

    interceptor = module.get(MapUserToSessionInterceptor);
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });
});
