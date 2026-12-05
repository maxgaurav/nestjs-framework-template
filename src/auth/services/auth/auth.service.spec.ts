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

  it('returns the user entity for the user id', async () => {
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

  /** A request whose `regenerate` swaps in a new session object, as express-session does */
  const fakeRequest = (saveError?: unknown) => {
    const saved: object[] = [];
    const makeSession = (id: string): any => ({
      id,
      regenerate(callback: (err?: unknown) => void) {
        request.session = makeSession('new');
        callback();
      },
      save(this: object, callback: (err?: unknown) => void) {
        saved.push(this);
        callback(saveError);
      },
    });
    const request: any = { session: makeSession('old') };
    request.session.auth = { isAuth: false, userId: null };
    return { request, saved };
  };

  it('signs the user in on the regenerated session, never the old one', async () => {
    const { request, saved } = fakeRequest();
    const oldSession = request.session;
    const user: UserEntity = { id: 1 } as any;

    await service.mapSessionWithUser(request, user, { secondFactor: true });

    expect(request.session.id).toBe('new');
    expect(request.session.auth).toEqual({
      isAuth: true,
      userId: user.id,
      secondFactor: true,
    });
    expect(saved).toEqual([request.session]);
    expect(oldSession.auth).toEqual({ isAuth: false, userId: null });
  });

  it('rejects when the regenerated session cannot be saved', async () => {
    const { request } = fakeRequest('errorPassed');
    await expect(
      service.mapSessionWithUser(request, { id: 1 } as any),
    ).rejects.toBe('errorPassed');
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
