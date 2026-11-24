# 03 — Entities and schema parity

**Status: not started.**

Goal: one MikroORM entity per Sequelize model, mapping **exactly** the schema the existing migrations
create. The Sequelize models stay in use until phase 05.

## Conventions (decision 6)

- Location: `src/databases/entities/` (domain subfolders allowed, e.g. `oauth/`), folder-free files
  `user.entity.ts`, `oauth/client.entity.ts`, as the models are today.
- Class names end in `Entity`: `UserEntity`, `ClientEntity`, `AccessTokenEntity`,
  `RefreshTokenEntity`, `AuthorizationChallengeEntity`.
- Decorators come from `@mikro-orm/decorators/legacy`, with an explicit `type` on every property (no
  reflection guessing, no `@mikro-orm/reflection`).
- Scalar properties keep the current snake_case names (`expires_at`, `is_revoked`, `grant_type`), so
  the default `UnderscoreNamingStrategy` maps them to the same columns.
- Relations replace the `*_id` scalars:
  `@ManyToOne(() => ClientEntity, { ref: true }) client!: Ref<ClientEntity>` maps to `client_id`.
  Read the FK without loading: `token.client.id`. Load on demand: `await token.client.load()`.
  Nullable relations use `nullable: true` and `Ref<X> | null`.
- Circular imports (`AccessToken` ↔ `User` etc.) keep the `() => X` thunk and use `Rel<X>` / `Ref<X>`
  for the property type, so decorator metadata never references an uninitialised class.
- Required properties use `!`; optional ones are `?` or `| null` to match the column. The
  AGENTS.md `declare` rule does **not** apply to entities: class fields and initializers survive
  hydration (spike S10). Phase 10 rewrites that rule.
- Properties the database, `onCreate` or an initializer fills (`created_at`, `updated_at`,
  `is_revoked`, …) are typed `Opt<T>`, so `em.create()` does not require them (spike).
- **Schema object names match the migrations**, so `migration:check` is empty. The spike diff was
  names only:
  - FK constraint names (`oauth_access_tokens_client_id_oauth_clients_fk`,
    `client_id_oauth_clients_id_fk`, …);
  - the unique constraint name `users_email_key`;
  - the FK indexes (`oauth_access_tokens_client_id`, …) declared with `@Index({ name })`.
  Set them explicitly on the entities, or with a naming strategy if the existing names follow a
  rule (they do not all follow one).
- `id` for numeric PKs: `bigint` mapped to `number` (`type: new BigIntType('number')`).
- `password` uses `hidden: true` (replaces `toJSON()` stripping it).
- Base classes:
  - `TimestampedEntity`: `created_at` (`onCreate`), `updated_at` (`onCreate` + `onUpdate`);
  - `BaseEntity extends TimestampedEntity`: numeric `id`.
  The static `EventEmitter` / `EventCallBackService` / `UrlGenerator` injection from
  `ModelBootstrapModule` is **not** carried over. Entities get no services; anything needing DI
  moves to subscribers (phase 07).

## Tasks

- [ ] `TimestampedEntity`, `BaseEntity`.
- [ ] `UserEntity` (`email` unique, `password` nullable and hidden).
- [ ] `ClientEntity`: uuid PK with DB default `uuid_generate_v4()` (`defaultRaw`), `name`, `secret`
      (nullable, a SHA-512 hash), `is_revoked` (default false), `grant_type` typed as `GrantTypes`,
      `is_public` (default false), `redirect_uris` and `scopes` (`text[]`, default `{}`; map with
      `ArrayType` / `columnType: 'text[]'` and confirm the generated schema matches).
- [ ] `AccessTokenEntity`: string PK, `client` (`ManyToOne`), `user` (nullable `ManyToOne`),
      `expires_at` nullable, `scopes` (`text[]`, default `{}`). Match the current `user_id` column
      type exactly (the model says `INTEGER.UNSIGNED`; check the migration).
- [ ] `RefreshTokenEntity`: string PK, `accessToken` → `access_token_id`, `expires_at` nullable.
- [ ] `AuthorizationChallengeEntity`: uuid PK with DB default, `user`, `client`, `challenge`,
      `algorithm`, `redirect_uri`, `expires_at` (nullable), `scopes` (`text[]`, default `{}`).
- [ ] Inverse collections (`OneToMany`) only where code needs them. None are needed today.
- [ ] Register all five in `default-connection-entities.ts`.
- [ ] **Parity check**, a test-support script or e2e spec:
  1. migrate a fresh database with the **existing** migrations;
  2. ask the MikroORM schema generator for the update SQL needed to match the entities.
  The result must be **empty**, or contain only differences listed and accepted in the Outcome
  (e.g. index names). Fix the entities, not the schema.

## Check

- The app boots with entities discovered (no metadata or TDZ errors), from `dist/` and under Vitest.
- The parity check passes.
- `npm run typecheck` and `npm run lint` are clean. No behaviour change: tests match the baseline.

## Outcome

_Not run yet._
