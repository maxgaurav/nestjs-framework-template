import { Injectable } from '@nestjs/common';
import { UserModel } from '../../databases/models/user.model.js';
import { Transaction } from 'sequelize';
import { InjectModel } from '@nestjs/sequelize';

@Injectable()
export class UserRepository {
  constructor(@InjectModel(UserModel) public userModel: typeof UserModel) {}

  /**
   * Find by email or returns null when not found
   * @param email
   * @param transaction
   */
  public findByEmail(
    email: string,
    transaction?: Transaction,
  ): Promise<UserModel | null> {
    return this.userModel
      .findOne({ where: { email }, transaction })
      .then((result) => (result ? result : null));
  }

  /**
   * Find user by email or fail
   * @param email
   * @param transaction
   */
  public findByEmailOrFail(
    email: string,
    transaction?: Transaction,
  ): Promise<UserModel> {
    return this.userModel.findOne({
      where: { email },
      transaction,
      rejectOnEmpty: true,
    });
  }

  /**
   * Finds the user or fails
   * @param id
   * @param transaction
   */
  public findOrFail(id: number, transaction?: Transaction): Promise<UserModel> {
    return this.userModel.findByPk(id, { transaction, rejectOnEmpty: true });
  }

  /**
   * Stores a new password hash (already hashed by HashEncryptService)
   * @param user
   * @param passwordHash
   * @param transaction
   */
  public updatePassword(
    user: UserModel,
    passwordHash: string,
    transaction?: Transaction,
  ): Promise<UserModel> {
    return user.setAttributes({ password: passwordHash }).save({ transaction });
  }
}
