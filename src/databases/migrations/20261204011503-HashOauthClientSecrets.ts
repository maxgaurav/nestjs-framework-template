import type { QueryInterface } from 'sequelize';
import { DataTypes as DataType } from 'sequelize';

/**
 * OAuth hardening phase 02a: client secrets are stored as SHA-512 hex digests (128 characters),
 * matching `hashClientSecret` in ClientRepository.
 *
 * Existing secrets are hashed in place, so clients keep authenticating with the secret they
 * have. Empty secrets (revoked public clients after a phase 01 rollback) and NULL (public
 * clients) are left alone, and so are values that already are a digest (128 hex characters;
 * generated secrets are 80), so running `up` again after a rollback never hashes a hash.
 *
 * `HASH_SECRETS_SQL` is exported for the e2e test.
 */
export const HASH_SECRETS_SQL = `UPDATE oauth_clients
    SET secret = encode(sha512(convert_to(secret, 'UTF8')), 'hex')
  WHERE secret IS NOT NULL AND secret <> ''
    AND secret !~ '^[0-9a-f]{128}$'`;

export default {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.changeColumn(
        'oauth_clients',
        'secret',
        { type: DataType.STRING(128), allowNull: true },
        { transaction },
      );
      await queryInterface.sequelize.query(HASH_SECRETS_SQL, { transaction });
    });
  },

  // A hash cannot be turned back into the secret: rolling back leaves the hashes in place, and
  // the column stays 128 characters wide so they fit. Clients created before the rollback stop
  // authenticating with the old code (it compares plain secrets) until they are given new
  // secrets.
  down: async () => {},
};
