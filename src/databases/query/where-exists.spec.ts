import { MikroORM } from '@mikro-orm/postgresql';
import { ReflectMetadataProvider } from '@mikro-orm/decorators/legacy';
import { DefaultConnectionEntities } from '../entities/default-connection-entities.js';
import { UserEntity } from '../entities/user.entity.js';
import { whereExists, whereNotExists } from './where-exists.js';

describe('whereExists', () => {
  let orm: MikroORM;

  // Builds SQL only: MikroORM connects on the first query, which these tests never run
  beforeAll(async () => {
    orm = await MikroORM.init({
      entities: DefaultConnectionEntities,
      metadataProvider: ReflectMetadataProvider,
      dbName: 'unused',
      allowGlobalContext: true,
    });
  });

  afterAll(() => orm.close());

  const tokensAfter = (user: string) =>
    `oauth_access_tokens t where t.user_id = ${user}.id and t.expires_at > ?`;

  it('correlates on the alias of the queried table and binds the values', () => {
    const date = new Date('2026-01-01T00:00:00Z');
    const qb = orm.em
      .createQueryBuilder(UserEntity, 'u')
      .where({ ...whereExists(tokensAfter, [date]) });

    expect(qb.getQuery()).toContain(
      'exists (select 1 from oauth_access_tokens t where t.user_id = u.id and t.expires_at > ?)',
    );
    expect(qb.getParams()).toEqual([date]);
  });

  it('never puts a value into the SQL', () => {
    const hostile = "'; drop table users; --";
    const qb = orm.em.createQueryBuilder(UserEntity, 'u').where({
      ...whereNotExists(
        (user) =>
          `oauth_access_tokens t where t.user_id = ${user}.id and t.id = ?`,
        [hostile],
      ),
    });

    expect(qb.getQuery()).toContain('not exists (select 1 from');
    expect(qb.getQuery()).not.toContain(hostile);
    expect(qb.getParams()).toEqual([hostile]);
  });

  it('combines with other conditions', () => {
    const qb = orm.em.createQueryBuilder(UserEntity, 'u').where({
      email: 'a@example.com',
      ...whereExists(tokensAfter, [new Date()]),
    });

    expect(qb.getQuery()).toMatch(/"u"\."email" = \? and exists \(/);
  });
});
