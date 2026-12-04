import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from './base.entity.js';

@Entity({ tableName: 'users' })
export class UserEntity extends BaseEntity {
  @Property({ type: 'string', unique: 'users_email_key' })
  email!: string;

  /** Never serialized; null for a user who has not set one */
  @Property({ type: 'string', nullable: true, hidden: true })
  password: string | null = null;
}
