import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { UserRepository } from '../../../repositories/user/user.repository.js';
import { UserEntity } from '../../../databases/entities/user.entity.js';
import { HashEncryptService } from '../hash-encrypt/hash-encrypt.service.js';
import { JwtService } from '@nestjs/jwt';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import { RefreshTokenRepository } from '../../../repositories/refresh-token/refresh-token.repository.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';

@Injectable()
export class AuthService {
  constructor(
    private userRepo: UserRepository,
    private hashEncryptService: HashEncryptService,
    private accessTokenRepo: AccessTokenRepository,
    private jwtService: JwtService,
    private refreshTokenRepo: RefreshTokenRepository,
    private transactions: TransactionProviderService,
  ) {}

  /**
   * Authenticate against user's password and email
   * @param email
   * @param password
   */
  @LoggingDecorator({
    messageBefore: 'Attempting to find user for credentials provided',
  })
  public async validateForPassword(
    email: string,
    password: string,
  ): Promise<UserEntity | null> {
    const user = await this.userRepo.findByEmail(email);
    if (!user) {
      return null;
    }

    if (!user.password) {
      return null;
    }

    if (!(await this.hashEncryptService.checkHash(password, user.password))) {
      return null;
    }

    // bcrypt, or argon2id below the current parameters: replace it now that the password is known.
    // Sign-in guards run before the request's transaction, so this write has its own scope.
    if (this.hashEncryptService.needsRehash(user.password)) {
      const passwordHash = await this.hashEncryptService.createHash(password);
      await this.transactions.createManaged(() =>
        Promise.resolve(this.userRepo.updatePassword(user, passwordHash)),
      );
    }

    return user;
  }

  /**
   * Returns current logged in user detail by user id
   * @param userId
   */
  public getLoggedInUser(userId: number): Promise<UserEntity> {
    return this.userRepo.findOrFail(userId);
  }

  /**
   * Signs the user in to the web session under a new session id (no session fixation). The data
   * goes on the session `regenerate` creates: the old object still names the destroyed id, and
   * saving it would bring that id back, signed in.
   * @param secondFactor the sign-in passed a second factor (read by silent login)
   */
  public mapSessionWithUser(
    request: Request,
    user: UserEntity,
    { secondFactor = false }: { secondFactor?: boolean } = {},
  ): Promise<boolean> {
    return new Promise((res, rej) => {
      request.session.regenerate((err?: Error) => {
        if (err) {
          rej(err);
          return;
        }
        request.session.auth = { isAuth: true, userId: user.id, secondFactor };
        request.session.save((err?: Error) => {
          if (err) {
            rej(err);
            return;
          }
          res(true);
        });
      });
    });
  }

  /**
   * Finds user by token
   * @param bearerToken
   */
  public async findUserByToken(
    bearerToken: string,
  ): Promise<UserEntity | null> {
    const accessToken = await this.findActiveAccessToken(bearerToken);
    // A client-only token (no user) does not authenticate a user
    return accessToken?.user?.$ ?? null;
  }

  /**
   * The active access token row a signed bearer token names, with its user loaded; throws for a
   * malformed or wrongly signed token
   */
  public async findActiveAccessToken(bearerToken: string) {
    const decodedId: string =
      await this.jwtService.verifyAsync<never>(bearerToken);
    return this.accessTokenRepo.findForActiveState(decodedId);
  }

  /**
   * Find refresh token from encrypted token
   * @param token
   */
  public async findRefreshToken(token: string) {
    const decodedId: string = await this.jwtService.verifyAsync<never>(token);

    return this.refreshTokenRepo.findWithAccessToken(decodedId);
  }

  /**
   * The signed bearer token (RS512 JWT) for an access or refresh token id
   * @param token
   */
  public createBearerToken(token: { id: string }): Promise<string> {
    return this.jwtService.signAsync(Buffer.from(token.id));
  }
}
