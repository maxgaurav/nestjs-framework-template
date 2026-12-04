import { QueryInterface, Sequelize } from 'sequelize';
import { DataTypes as DataType } from 'sequelize';

/**
 * OAuth hardening phase 01:
 * - clients register the redirect URIs they may receive codes on, and can be public (no secret);
 * - codes remember the redirect URI they were issued for and expire;
 * - `scopes` exists on clients, codes and access tokens, empty and unused until scopes are needed.
 */
const emptyTextArray = (sequelize: Sequelize) =>
  sequelize.literal(`'{}'::text[]`);

export default {
  up: async (queryInterface: QueryInterface, sequelize: Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'oauth_clients',
        'redirect_uris',
        {
          type: DataType.ARRAY(DataType.TEXT),
          allowNull: false,
          defaultValue: emptyTextArray(sequelize),
        },
        { transaction },
      );
      await queryInterface.addColumn(
        'oauth_clients',
        'is_public',
        { type: DataType.BOOLEAN, allowNull: false, defaultValue: false },
        { transaction },
      );
      // 128 wide: phase 02a stores SHA-512 hex digests, and a rollback leaves them in place
      await queryInterface.changeColumn(
        'oauth_clients',
        'secret',
        { type: DataType.STRING(128), allowNull: true },
        { transaction },
      );

      await queryInterface.addColumn(
        'oauth_authorization_challenges',
        'redirect_uri',
        { type: DataType.TEXT, allowNull: false, defaultValue: '' },
        { transaction },
      );
      await queryInterface.addColumn(
        'oauth_authorization_challenges',
        'expires_at',
        { type: DataType.DATE, allowNull: true },
        { transaction },
      );

      for (const table of [
        'oauth_clients',
        'oauth_authorization_challenges',
        'oauth_access_tokens',
      ]) {
        await queryInterface.addColumn(
          table,
          'scopes',
          {
            type: DataType.ARRAY(DataType.TEXT),
            allowNull: false,
            defaultValue: emptyTextArray(sequelize),
          },
          { transaction },
        );
      }
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const table of [
        'oauth_clients',
        'oauth_authorization_challenges',
        'oauth_access_tokens',
      ]) {
        await queryInterface.removeColumn(table, 'scopes', { transaction });
      }

      await queryInterface.removeColumn(
        'oauth_authorization_challenges',
        'expires_at',
        { transaction },
      );
      await queryInterface.removeColumn(
        'oauth_authorization_challenges',
        'redirect_uri',
        { transaction },
      );

      // Public clients have no secret, and the column becomes required again: revoke them and
      // give them an empty secret, which can never authenticate (client_secret must be non-empty)
      await queryInterface.sequelize.query(
        `UPDATE oauth_clients SET secret = '', is_revoked = true WHERE secret IS NULL`,
        { transaction },
      );
      // 128 wide, not the original 100: after phase 02a the column holds SHA-512 hex digests
      await queryInterface.changeColumn(
        'oauth_clients',
        'secret',
        { type: DataType.STRING(128), allowNull: false },
        { transaction },
      );
      await queryInterface.removeColumn('oauth_clients', 'is_public', {
        transaction,
      });
      await queryInterface.removeColumn('oauth_clients', 'redirect_uris', {
        transaction,
      });
    });
  },
};
