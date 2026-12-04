import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service.js';
import { UserRepository } from '../../../repositories/user/user.repository.js';
import { HashEncryptService } from '../hash-encrypt/hash-encrypt.service.js';
import { UserEntity } from '../../../databases/entities/user.entity.js';
import { ConfigService } from '@nestjs/config';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { JwtService } from '@nestjs/jwt';
import { RefreshTokenRepository } from '../../../repositories/refresh-token/refresh-token.repository.js';
import { RefreshTokenEntity } from '../../../databases/entities/oauth/refresh-token.entity.js';

const FakedEmail = 'email@email.com';
describe('AuthService', () => {
  let service: AuthService;
  let hashService: HashEncryptService;

  const configService: ConfigService = {
    getOrThrow: (key: string) =>
      ({
        system: { secret: 'app-secret' },
        // Cheap argon2id parameters: these tests check behaviour, not cost
        passwordHashing: {
          memoryKiB: 1024,
          passes: 1,
          parallelism: 1,
          maxConcurrent: 2,
        },
      })[key],
  } as any;
  const accessTokenRepo: AccessTokenRepository = {
    findForActiveState: (value: any) => value,
  } as any;
  const jwtService: JwtService = {
    decode: (value: any) => value,
    verifyAsync: (value: any) => value,
  } as any;

  const userRepo: UserRepository = {
    findByEmail: (value: any) => value,
    findOrFail: (value: any) => value,
  } as any;

  const refreshTokenRepo: RefreshTokenRepository = {
    findWithAccessToken: (value: any) => value,
  } as any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UserRepository,
          useValue: userRepo,
        },
        {
          provide: ConfigService,
          useValue: configService,
        },
        {
          provide: AccessTokenRepository,
          useValue: accessTokenRepo,
        },
        {
          provide: TransactionProviderService,
          useValue: { createManaged: (callback: () => unknown) => callback() },
        },
        {
          provide: JwtService,
          useValue: jwtService,
        },
        {
          provide: RefreshTokenRepository,
          useValue: refreshTokenRepo,
        },
        HashEncryptService,
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    hashService = module.get<HashEncryptService>(HashEncryptService);
    hashService.onApplicationBootstrap();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should return user when user is found and hash passes', async () => {
    const user: UserEntity = {
      id: 1,
      email: FakedEmail,
      password: await hashService.createHash('password'),
    } as any;
    const findByEmailSpy = vi
      .spyOn(userRepo, 'findByEmail')
      .mockReturnValueOnce(Promise.resolve(user));

    expect(await service.validateForPassword(user.email, 'password')).toEqual(
      user,
    );
    expect(findByEmailSpy).toHaveBeenCalledWith(user.email);
  });

  it('should return null when user is not found', async () => {
    const user: UserEntity = {
      id: 1,
      email: FakedEmail,
      password: await hashService.createHash('password'),
    } as any;

    const findByEmailSpy = vi
      .spyOn(userRepo, 'findByEmail')
      .mockReturnValueOnce(Promise.resolve(null));

    expect(await service.validateForPassword(user.email, 'password')).toEqual(
      null,
    );
    expect(findByEmailSpy).toHaveBeenCalledWith(user.email);
  });

  it('should return null when password hash do not match', async () => {
    const user: UserEntity = {
      id: 1,
      email: FakedEmail,
      password: await hashService.createHash('passwordNotMatch'),
    } as any;

    const findByEmailSpy = vi
      .spyOn(userRepo, 'findByEmail')
      .mockReturnValueOnce(Promise.resolve(user));

    expect(await service.validateForPassword(user.email, 'password')).toEqual(
      null,
    );
    expect(findByEmailSpy).toHaveBeenCalledWith(user.email);
  });

  it('should return the user model form service for the user id', async () => {
    const user: UserEntity = {
      id: 1,
      email: FakedEmail,
      password: 'passwordHash',
    } as any;

    const findByIdOrFailSpy = vi
      .spyOn(userRepo, 'findOrFail')
      .mockReturnValueOnce(Promise.resolve(user));

    expect(await service.getLoggedInUser(user.id)).toEqual(user);
    expect(findByIdOrFailSpy).toHaveBeenCalledWith(user.id);
  });

  it('should map user to session', async () => {
    const session = {
      save: (value: any) => value,
      regenerate: (value: any) => value,
    } as any;

    const regenerateSpy = vi
      .spyOn(session, 'regenerate')
      .mockImplementation((callback: any) => {
        callback();
      });

    const saveSpy = vi
      .spyOn(session, 'save')
      .mockImplementation((callback: any) => {
        callback();
      });

    const user: UserEntity = { id: 1 } as any;
    await service.mapSessionWithUser(session, user);
    expect(session).toEqual(
      expect.objectContaining({
        auth: { isAuth: true, userId: user.id },
      }),
    );
    expect(regenerateSpy).toHaveBeenCalled();
    expect(saveSpy).toHaveBeenCalled();
  });

  it('should throw error when mapping of user to session fails to be saved', async () => {
    const session = {
      save: (value: any) => value,
      regenerate: (value: any) => value,
    } as any;

    const saveSpy = vi
      .spyOn(session, 'save')
      .mockImplementation((callback: any) => {
        callback('errorPassed');
      });

    const regenerateSpy = vi
      .spyOn(session, 'regenerate')
      .mockImplementation((callback: any) => {
        callback();
      });

    const user: UserEntity = { id: 1 } as any;
    let errorThrown = false;
    try {
      await service.mapSessionWithUser(session, user);
    } catch (err) {
      if (err === 'errorPassed') {
        errorThrown = true;
      }
    }
    expect(saveSpy).toHaveBeenCalled();
    expect(errorThrown).toEqual(true);
    expect(regenerateSpy).toHaveBeenCalled();
  });

  it('returns the user of an active access token', async () => {
    const decodeSpy = vi
      .spyOn(jwtService, 'verifyAsync')
      .mockReturnValue(Promise.resolve('decoded') as any);
    const user: UserEntity = { id: 1 } as any;
    const findActiveToken = vi
      .spyOn(accessTokenRepo, 'findForActiveState')
      .mockReturnValue(Promise.resolve({ id: 'id', user: { $: user } }) as any);

    expect(await service.findUserByToken('token')).toEqual(user);
    expect(decodeSpy).toHaveBeenCalledWith('token');
    expect(findActiveToken).toHaveBeenCalledWith('decoded');
  });

  it('returns null when no active access token matches', async () => {
    vi.spyOn(jwtService, 'verifyAsync').mockReturnValue(
      Promise.resolve('decoded') as any,
    );
    vi.spyOn(accessTokenRepo, 'findForActiveState').mockReturnValue(
      Promise.resolve(null),
    );

    expect(await service.findUserByToken('token')).toEqual(null);
  });

  it('returns null for a client-only access token (no user)', async () => {
    vi.spyOn(jwtService, 'verifyAsync').mockReturnValue(
      Promise.resolve('decoded') as any,
    );
    vi.spyOn(accessTokenRepo, 'findForActiveState').mockReturnValue(
      Promise.resolve({ id: 'id', user: null }) as any,
    );

    expect(await service.findUserByToken('token')).toEqual(null);
  });

  it('should return refresh token from hashed token', async () => {
    const decodeSpy = vi
      .spyOn(jwtService, 'verifyAsync')
      .mockReturnValue(Promise.resolve('token') as any);
    const refreshToken: RefreshTokenEntity = { id: 'token' } as any;
    const findSpy = vi
      .spyOn(refreshTokenRepo, 'findWithAccessToken')
      .mockReturnValue(Promise.resolve(refreshToken) as any);

    expect(await service.findRefreshToken('hashed')).toEqual(refreshToken);
    expect(decodeSpy).toHaveBeenCalledWith('hashed');
    expect(findSpy).toHaveBeenCalledWith('token');
  });
});
