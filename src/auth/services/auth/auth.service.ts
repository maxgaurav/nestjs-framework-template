import { Injectable } from '@nestjs/common';
import { UserRepository } from '../../../repositories/user/user.repository.js';
import { UserModel } from '../../../databases/models/user.model.js';
import { HashEncryptService } from '../hash-encrypt/hash-encrypt.service.js';
import { Session } from 'express-session';
import { JwtService } from '@nestjs/jwt';
import { AccessTokenRepoService } from '../oauth/access-token-repo/access-token-repo.service.js';
import { RefreshTokenRepoService } from '../oauth/refresh-token-repo/refresh-token-repo.service.js';
import { RefreshTokenModel } from '../../../databases/models/oauth/refresh-token.model.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';

@Injectable()
export class AuthService {
  constructor(
    private userRepo: UserRepository,
    private hashEncryptService: HashEncryptService,
    private accessTokenRepo: AccessTokenRepoService,
    private jwtService: JwtService,
    private refreshTokenRepo: RefreshTokenRepoService,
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
  ): Promise<UserModel | null> {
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

    // bcrypt, or argon2id below the current parameters: replace it now that the password is known
    if (this.hashEncryptService.needsRehash(user.password)) {
      await this.userRepo.updatePassword(
        user,
        await this.hashEncryptService.createHash(password),
      );
    }

    return user;
  }

  /**
   * Returns current logged in user detail by user id
   * @param userId
   */
  public getLoggedInUser(userId: number): Promise<UserModel> {
    return this.userRepo.findOrFail(userId);
  }

  /**
   * Map user to session to setup authenticated state
   * @param session
   * @param user
   */
  public mapSessionWithUser(
    session: Session & {
      auth?: { isAuth: boolean; userId: number | null };
    },
    user: UserModel,
  ): Promise<boolean> {
    session.auth = {
      isAuth: true,
      userId: user.id,
    };
    return new Promise((res, rej) => {
      session.regenerate((err: Error) => {
        if (err) {
          rej(err);
          return;
        }

        session.save((err: Error) => {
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
  public async findUserByToken(bearerToken: string): Promise<UserModel | null> {
    const decodedId: string =
      await this.jwtService.verifyAsync<never>(bearerToken);

    const accessToken =
      await this.accessTokenRepo.findForActiveState(decodedId);
    if (accessToken === null) {
      return null;
    }

    if (accessToken.user_id === null) {
      return null;
    }

    return this.getLoggedInUser(accessToken.user_id);
  }

  /**
   * Find refresh token from encrypted token
   * @param token
   */
  public async findRefreshToken(
    token: string,
  ): Promise<RefreshTokenModel | null> {
    const decodedId: string = await this.jwtService.verifyAsync<never>(token);

    return this.refreshTokenRepo.find(decodedId);
  }
}
