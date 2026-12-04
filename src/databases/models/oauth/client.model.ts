import {
  Column,
  DataType,
  PrimaryKey,
  Table,
  Default,
} from 'sequelize-typescript';
import { DatesMapping } from '../dates-mapping.js';
import { GrantTypes } from '../../../auth/grant-types/grant-type-implementation.js';

@Table({ tableName: 'oauth_clients' })
export class ClientModel extends DatesMapping<ClientModel> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column({
    type: DataType.UUID,
  })
  declare public id: string;

  @Column
  declare public name: string;

  /** Null for public clients (they authenticate with PKCE, not a secret) */
  @Column(DataType.STRING)
  declare public secret: string | null;

  @Column
  declare public is_revoked: boolean;

  @Column(DataType.STRING)
  declare public grant_type: GrantTypes;

  /** Codes are only ever sent to one of these, compared as exact strings */
  @Column(DataType.ARRAY(DataType.TEXT))
  declare public redirect_uris: string[];

  /** A public client (SPA, native app) has no secret and must use PKCE */
  @Column(DataType.BOOLEAN)
  declare public is_public: boolean;

  /** Not used yet (OAuth hardening decision 13) */
  @Column(DataType.ARRAY(DataType.TEXT))
  declare public scopes: string[];
}
