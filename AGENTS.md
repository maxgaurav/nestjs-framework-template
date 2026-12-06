# NestJS Framework Template — Agent Guide

## Stack

- Node.js 26 (`.nvmrc`), NestJS 12, native ES modules, strict TypeScript
- TypeScript 7 (`typescript-native`, the Go compiler) builds and type-checks; TypeScript 6 (`typescript`) stays for the Nest schematics and the IDE
- MikroORM 7 on PostgreSQL (`@mikro-orm/postgresql`, legacy decorators): Unit of Work, an EntityManager per request or managed transaction (no global context). Migrations run on MikroORM's migrator, written with Kysely's schema builder
- Twig 3 for server-rendered views and email templates
- `@nestjs/mail` (Mailables), `@nestjs/storage` (disks), `nest-commander` (CLI), `@nestjs/event-emitter`
- `@nestjs/authentication` for MFA (TOTP, recovery codes) and passkey checks only (see "Auth")
- Vitest (unit + e2e), oxlint (type-aware), Prettier

## Commands

- `npm run build` — tsgo compile to `dist/` (about 0.4 s); `npm run typecheck` — TS 7, `src` + `test`
- `npm run start:dev` — compile in watch mode and restart `dist/main.js`; `npm run start:prod`
- Production: pm2 cluster mode with `ecosystem.config.cjs`; deploy with `npm run build && pm2 reload ecosystem.config.cjs --env production` (never `restart`). Zero downtime relies on `process.send('ready')` after `app.listen` in `main.ts` (`wait_ready`), `enableShutdownHooks` (SIGINT/SIGTERM) and `HttpDrainService` (`Connection: close` once shutdown starts, plus a 1 s grace before the server closes). Keep the app's own cluster (`CLUSTER_ENABLE`) off under pm2.
- `npm run lint` — oxlint **and** `prettier --check` (formatting fails lint, as with the old ESLint + Prettier plugin); `npm run lint:fix` — oxlint autofix + Prettier write; `npm run lint:code` — oxlint only
- `npm test` — unit (`src/**/*.spec.ts`); `npm run test:e2e` — e2e (`test/**/*.e2e-spec.ts`, needs PostgreSQL); `npm run test:all`
- `npm run app:command -- <command>` — run a CLI command straight from `src` (see "Migrations & CLI"); `npm run tinker` — REPL with every provider (`get(UserRepository)`) and `em`, also from `src`. Tinker uses the global EntityManager: `em.flush()` writes, `em.clear()` reads fresh. Neither builds nor touches `dist/`, so a running `dist/main.js` is unaffected.
- `scripts/register-ts.mjs` is the ts-node replacement behind them: a Node module hook that compiles `.ts` in memory with oxc (legacy decorators + `design:*` metadata) and maps `./x.js` imports to `./x.ts`. Transpile only: it does not type-check.
- Fresh checkout: copy `.env.example` to `.env`, then `app:generate-secret`, `app:generate-secret --mfa`, `oauth:generate-keys`, `database:create`, `migration:run`

## Layout

- **Folder-per-class only for a file with its own unit test**: `name/name.kind.ts` next to `name/name.kind.spec.ts` (e.g. `web/web.guard.ts`). A new service, controller or mailable **without** a unit test is a flat file inside a grouping directory (e.g. `src/mail/mailables/welcome.mail.ts`, `src/<module>/services/user.service.ts`), not a folder of its own. Existing folder-per-class files stay as they are; move a file into its own folder when it gets a spec.
- Feature code lives under the owning module (`src/<module>/`). Cross-cutting modules may be `@Global()` (`CommonModule`, `AuthModule`, `TransactionManagerModule`, `RepositoriesModule`, etc.).
- Prefer matching patterns already in this repo; keep changes focused on the task.

### ES modules

The app is native ESM (`"type": "module"`):

- Relative imports use the **`.js` extension** of the compiled file (`import { X } from './x.service.js'`); directory imports use `./dir/index.js`. Subpath imports into packages without an `exports` map need it too.
- Use `import.meta.dirname` / `import.meta.filename`, never `__dirname` / `require()` (use `createRequire(import.meta.url)` only if unavoidable).
- CommonJS packages that build their exports dynamically (e.g. `twig`, `jsonwebtoken`) must use a **default import** (`import Twig from 'twig'`); `import * as` only exposes `default` under native ESM.
- Migrations are ES modules exporting one class that extends `BaseMigration` (see "Migrations & CLI").

## TypeScript strictness

`tsconfig.json` is strict across `src` and `test`: `strict` plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`. `npm run typecheck` (TS 7) must report 0 errors.

- **Entities**: required properties use `!` (`name!: string;`), nullable ones `T | null` with an initializer (`= null`), values the database or app fills on create `Opt<T>` (`created_at!: Opt<Date>`, `is_revoked: Opt<boolean> = false`). Every `@Property` names its `type` explicitly: the reflect metadata provider cannot see `T | null`, unions or array types. Relations are `Ref<X>` (`@ManyToOne(() => X, { ref: true })`); secrets are `hidden: true`; computed values use `@Formula` (`lazy: true` unless always needed).
- **DTOs, API resources, Swagger response classes**: definite assignment on required fields (`public email!: string;`); `ValidationPipe` / class-transformer assign them. Optional fields stay `?`.
- **State set by a lifecycle hook**: `!` plus a comment naming the hook (e.g. `onApplicationBootstrap`). Never use `!` for a value that can really be missing; type it `T | undefined` and handle it.
- **Indexed access** returns `T | undefined`: handle it (early throw, default, guard) instead of `!`.
- **`override`** on every member that overrides a base class member.
- **Config loaders** read `process.env['KEY']` and use `satisfies XConfig` (never `as XConfig`), so a missing or mistyped key fails to compile. Variables the app cannot run without use `requiredEnv('KEY')` (fails at boot).
- **Session data** is typed by augmenting `express-session`'s `SessionData` in `src/express.d.ts`; add new session keys there instead of casting `req.session`.
- `exactOptionalPropertyTypes` is **deliberately off**: MikroORM, class-validator, `node:tls` and `@nestjs/storage` option types reject an explicit `undefined` , and the workarounds add noise without safety.
- Unused parameters required by a signature are prefixed with `_`.

## API vs web controllers

- **API (JSON)** — versioned controllers (`version: ['1']`, global prefix `api/v`), `ResourceConversionInterceptor`, `@ResourceMap`, auth via token guards. Return entities/repository results; resources shape the response.
- **Web (HTML)** — Twig views under `views/`, session/flash interceptors from `session-manager`, web auth/redirect flow. Do not apply API resource conversion to web pages.
- **Sessions** — API routes are **stateless**: `SessionManagerModule` mounts the session (and flash) middleware on web routes only and excludes `api/*`, `oauth/token`, `health`, `files/*` and `storage/*` (`STATELESS_ROUTES`). Never call `req.session.destroy()` to "clean up" after an API call. Session-dependent code checks `if (!req.session)` instead of matching URLs.
- **Cookie authentication on an API route** is the exception, in two documented forms:
  1. **Session cookie:** put those endpoints in their own controller marked `@UseSession()`, authenticate with a session guard, and rely on the built-in same-origin check (state-changing requests from another origin get 403) plus the `SameSite=Lax`, `HttpOnly` session cookie.
  2. **Cookie-mode token clients (SPAs):** no session. `AccessTokenGuard` reads `__Host-at-<slug>` of the cookie client the request's `Origin` belongs to (`allowed_origins`; no `Origin` → 401, never a `Referer` fallback), the token must be that client's, and `POST`/`PUT`/`PATCH`/`DELETE` must be `Content-Type: application/json` (403 otherwise). An `Authorization: Bearer` header always wins. Cookies are per client (`TokenCookiesService`: `HttpOnly; Secure; SameSite=Strict`, no `Domain`; the refresh cookie only on `/oauth/token`); a new sign-in ends the client's previous cookie session; `POST /oauth/logout` (`?everywhere=1`) revokes and clears. CORS allows `ALLOWED_ORIGINS` plus every active cookie client's origins, with credentials, **read at boot**: a new or changed cookie client needs a restart, and boot fails when `ALLOWED_ORIGINS=*` while a cookie client exists.

### API REST controllers

Main resource API controllers should be **RESTful**. Prefer these handler names and HTTP mappings:

| Method   | Path             | Handler              | Behavior                                                        |
| -------- | ---------------- | -------------------- | --------------------------------------------------------------- |
| `GET`    | `/`              | `index`              | Paginated result **or** an array of results                     |
| `POST`   | `/`              | `store`              | Create                                                          |
| `GET`    | `/:entityId`     | `show`               | Single resource                                                 |
| `PUT`    | `/:entityId`     | `update`             | Full replace / update with all fields                           |
| `PATCH`  | `/:entityId/...` | (named action)       | Partial / minor updates; keep the id segment as the path prefix |
| `DELETE` | `/:entityId`     | `destroy` / `remove` | Delete                                                          |

- Route param names must be **meaningful**, not bare `id` (e.g. `userId`, `clientId`).
- Resolve route ids with a **map-to-param pipe** (folder-per-class, e.g. `map-user-to-param/map-user-to-param.pipe.ts`). The pipe calls the repository's `findOrFail` (or its entity-named lookup, e.g. `findPasskeyOrFail`) and injects the loaded entity into the handler, so the controller stays on the **positive flow** (load failures surface as exceptions; handle exceptions only where the use case needs special treatment).

### API controller responsibilities

- Controllers should remain thin and primarily coordinate HTTP concerns: route parameters, DTOs, guards, and invoking the appropriate service/use case.
- Do not put business logic, database queries, or complex data transformations in controllers.
- Services own application/use-case logic.
- Repositories own persistence and database access.
- API resources own response representation.
- Reuse existing project infrastructure rather than implementing endpoint-specific behavior that is already handled globally.

## API DTOs

- **Every API input must use a DTO.** Do not accept arbitrary request objects or inline object types for API request bodies/query parameters when a DTO is appropriate.
- Create DTOs for request inputs such as body, query parameters, and other structured API input.
- **Each request object should have its own DTO class.** Do not reuse a DTO merely because two objects happen to have similar fields if they represent different API concepts.
- DTOs describe the **external API contract**, not database entities. Do not use entities as request DTOs.
- DTOs should contain input validation/declaration appropriate for the project's existing validation infrastructure.
- **Document every DTO property with NestJS Swagger `@ApiProperty` / `@ApiPropertyOptional` as appropriate.** Keep Swagger metadata accurate and synchronized with the actual DTO behavior.
- Required/optional status in Swagger must accurately reflect the DTO validation and API contract.
- Use Swagger helpers to derive DTOs rather than manually duplicating definitions where appropriate.

#### Store / Update DTOs

- Use a dedicated **store/create DTO** for creation inputs.
- Use a dedicated **update DTO** for update inputs.
- If the update request has the **same fields and semantics as the store request**, the update DTO should extend the store DTO rather than duplicating all properties.
- Use NestJS Swagger/mapped-type helpers such as `PartialType`, `PickType`, `OmitType`, or `IntersectionType` as appropriate to accurately add, remove, or change fields.
- When an update DTO differs from the store DTO, explicitly derive it from the appropriate base DTO where practical instead of duplicating fields.
- Do not use `PartialType` when update semantics are not actually equivalent to making the store fields optional.
- Keep Swagger metadata correct after using mapped types; use the appropriate Swagger mapped-type utilities rather than TypeScript-only utility types when API documentation is affected.

Example:

```ts
export class StoreUserDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  password: string;
}

export class UpdateUserDto extends PartialType(StoreUserDto) {
  @ApiPropertyOptional()
  @IsOptional()
  name?: string;
}
```

If an update should omit or add fields, use the appropriate Swagger-compatible mapped type instead of duplicating the entire DTO.

## Auth (route guards)

Pick the guard that matches the entry point (see `src/auth/guards/`):

- **Web session login** — `WebGuard` (and related web/redirect interceptors)
- **API bearer access token** — `AccessTokenGuard`
- Guards are plain `CanActivate` classes (no Passport). Sign-in steps extend `CredentialsGuard` (`src/auth/guards/credentials/`), which keeps one refusal shape: `UnauthorizedException` from the step → 422 with the credentials error, other errors as thrown, nothing resolved → 401.
- **OAuth wire format is standard** (RFC 6749, RFC 7636, RFC 6750) and only the standard names exist: authorize with `response_type=code`, `redirect_uri`, `code_challenge_method=S256` (`plain` refused; PKCE required for public clients); token requests with `grant_type=authorization_code` (`code`, `redirect_uri`, `code_verifier`) or `refresh_token`, form-urlencoded or JSON, answered 200 with `token_type` / `expires_in`. `GrantTypes` is how a client is **registered** (`pkce`, `authorization-code`, deprecated `password`); `TokenGrantTypes` is the request's `grant_type`. Refusals on the token endpoint throw `OAuthError` (RFC 6749 §5.2, `OAuthErrorFilter`); refusals on the authorization page after the client and redirect URI are verified throw `AuthorizationRedirectError` (back to the client with `error` and `state`). Only the deprecated `password` grant keeps its old 422 validation errors.
- **OAuth token endpoint** (`POST /oauth/token`) — `LoginAccessTokenGuard` (`TokenRequestService`), read with `@TokenGrant()`. `TokenRequestService` authenticates the client for every standard grant (HTTP Basic `client_secret_basic` or the body, never both; a public client sends only `client_id`; `ClientRepository.findForAuthentication`) and passes it to the grant. A new grant is a class implementing `GrantTypeImplementation` under `src/auth/grant-types/`, registered in `StandardGrants` and the `AuthModule` providers. Refresh is the `refresh_token` grant (RFC 6749 §6); there is no separate refresh endpoint. Refresh tokens are bound to their client and rotated on use.
- **Token lifetimes are per client** (`oauth_clients.access_ttl` / `refresh_ttl`, seconds; default 30 days; `NULL` = never expires), set with `--access-ttl` / `--refresh-ttl <seconds|none>` on `oauth:generate-client` and `oauth:client:update`. `TokenIssuerService` computes `expires_at` from them for every grant; there is no app-wide lifetime setting. In production, boot logs a warning naming active clients whose tokens never expire.
- **Refresh-token families:** a sign-in starts a family (`oauth_access_tokens.family_id`); each refresh rotates within it under a row lock (`RefreshTokenRepository.lockForRotation`, `SELECT … FOR UPDATE`). The rotated refresh token is kept (`rotated_at`, `successor`) and its access token revoked (`revoked_at`), never deleted. Presenting it again within 30 s (`REFRESH_REUSE_GRACE_MS`) returns the successor pair; later, the grant revokes the whole family (`AccessTokenRepository.revokeFamily`) and answers invalid. A refresh token is usable only while its access token is not revoked (`isExchangeable`).
- **`password` grant is deprecated.** It exists only so apps from older codebases keep working while they move to this template; it is kept (not scheduled for removal) but stays deprecated. Do not create new `password` clients, build features on it, or extend it (new sign-in methods such as SSO, passkeys or MFA belong on the authorization page, which this grant bypasses). New apps, including first-party SPAs and native apps, use `pkce` through the authorization flow. It refuses users with MFA and `require_mfa` clients (`invalid_grant`): it has no second step.
- **Client secrets are stored hashed** (SHA-512, `hashClientSecret` in `ClientRepository`) and compared in constant time, never in SQL. The plain secret exists only in what `ClientRepository.create` / `rotateSecret` return and is printed once by `oauth:generate-client` / `oauth:client:update --rotate-secret`. Public clients (`pkce` only) have no secret.
- **Clients register exact redirect URIs** (`oauth:generate-client --redirect-uri`, `oauth:client:update --add-redirect-uri`); the authorization page refuses any other URI and never redirects to it. The one exception is the port of loopback IP redirects (`http://127.0.0.1`, `http://[::1]`) for native apps (`redirectUriMatches`, RFC 8252 §7.3); `localhost` and everything else match exactly.
- **Sign-in rate limits** (`@nestjs/throttler`, `src/auth/rate-limits/`): `POST /oauth/token` per IP and per `client_id`, the authorization page's email and password steps per IP and per email; `RATE_LIMIT_*` variables, 429 on excess. Storage is in memory, so in cluster mode each worker counts separately. A route guarded by `ThrottlerGuard` runs every named throttler: skip the others with `@SkipThrottle(TOKEN_ONLY | LOGIN_ONLY)`. `/oauth/token` responses carry `Cache-Control: no-store` (`NoStoreMiddleware`).
- **Encryption** (`HashEncryptService.encrypt` / `decrypt`): AES-256-GCM with a random IV per value and an HKDF-SHA-512 key from `APP_SECRET`; pass `{ ttlMs }` for values that must expire (the authorization form token: 30 minutes). Never a fixed IV, CTR or a key derived with a fixed salt.
- **Bearer tokens** are RS512 with a `kid` (RFC 7638 thumbprint), 4096-bit RSA minimum (boot fails below it). `jwtOptionsForKeys` (`src/auth/services/jwt-token-manager/jwt-key-set.ts`) is the only place that sets algorithms and keys: verification accepts RS512 only, with `storage/previous-public-key.pem` for tokens that name it (kept by `oauth:generate-keys --rotate`, removed by `oauth:keys:drop-previous`). Derive keys from secrets with HKDF, never a plain hash or a fixed salt.
- **Passwords** are hashed with argon2id from `node:crypto` (`HashEncryptService.createHash`, PHC strings, `ARGON2_*` parameters with boot-time minimums, a per-process concurrency limit). Never bcrypt for new code: bcrypt hashes are only checked, then replaced on the next successful sign-in.
- **Authorization page:** `AuthorizationGuard` (`AuthorizationLoginService`) resolves who signed in with a password, read with `@AuthorizationSignIn()`; the passkey button is `AuthorizationPasskeyService`; the sign-in link is `AuthorizationMagicLinkService` (the link's id in `session.authorizationMagicLink`, so it works only in the browser that asked; mailed after commit by `MagicLinkRequestedListener`, not awaited). Every first factor ends in `AuthorizationSignInService.signedIn(user, authorization, session, { secondFactor })`: it sends the user to the MFA step (`/oauth/authorization/mfa`, `session.authorizationMfa`, 10 minutes) when they have an authenticator or the client has `require_mfa`, otherwise issues the code through `AuthorizationCompletionService.complete`, the only place a signed-in user becomes a code. A new sign-in method (e.g. Google) resolves the user and calls `signedIn`; `secondFactor: true` only for a method that is two factors itself (a user-verified passkey). Handlers return an `AuthorizationOutcome`, turned into the redirect by `AuthorizationRedirector`. The validated request is in `session.authorizationRequest` from the login page until a code is issued. Signing in to the web session is `AuthService.mapSessionWithUser(request, …)` (via `MapUserToSessionInterceptor`): it regenerates the session and writes `session.auth` (with `secondFactor`) on the **new** one; never write sign-in state on the session object from before `regenerate`. **Silent login** (`oauth_clients.allow_silent_login`, `AuthorizationSignInService.silentSignIn`): the login page's GET sends a signed-in browser on through `signedIn` (so the MFA step still applies) by throwing `SilentSignInError` for `SilentSignInFilter` to redirect; `prompt=login` shows the form. A step reached without the steps before it throws `SignInExpiredError` (the error page, not the web login redirect).
- **MFA and passkeys** come from `@nestjs/authentication`, used **only** through `MfaService` and `PasskeyService` as checkers, with `globalGuard: false`. Never enable its global guard or use its sessions, tokens or `SignInService`: sign-in is the authorization page's. Its storage is ours: `DatabaseMfaStore` / `DatabasePasskeyStore` (only call `MfaRepository` / `PasskeyRepository`), plus `UnusedSessionStore`, which fails every call (the package demands a `sessions` store in production). Its user ids are strings: convert with `toPackageUserId` / `fromPackageUserId`. Its boot warning "no credential provider is registered" is expected. Routes that check MFA codes or passkeys do **not** use `TransactionInterceptor`: the store writes commit at once, so a refused code still counts towards the lockout; they issue codes in their own managed transaction. Weakening an account (turning MFA off, new recovery codes, adding a passkey while MFA is on) needs a current code (`MfaCodeService`), not only the bearer token.
- Use `@AuthUser()` for the authenticated user on protected handlers.

### Authorization

- Authentication establishes who the caller is; it does not automatically establish resource access.
- Resource ownership and permission checks must still be enforced where required.
- Never assume an authenticated user can access an arbitrary resource identified by a route parameter.
- Reuse existing authorization/grant patterns rather than implementing ad-hoc permission checks.

## Transactions

- Repositories inject `EntityManager` and MikroORM resolves the **context** one: the request's (`RequestContextMiddleware`) or, inside a managed transaction, the transaction's. Never pass a `transaction` or an EntityManager through calls. With `allowGlobalContext: false`, database access outside any context fails loudly ("global EntityManager"): non-HTTP entry points (CLI, listeners run outside a request, scripts) open one with `createManaged`.
- **Unit of Work:** change entities, never "save" them. `repository.create(...)` / property changes / `repository.remove(...)` are written when the managed scope flushes, and **everything dirty in the context is written**. Call `flush()` yourself only to get a database-generated value early or to catch a constraint error locally. UUID ids are generated in the app (`randomUUID()`), so they exist before the flush.
- For HTTP mutations that need a DB transaction: `@UseInterceptors(TransactionInterceptor)` (`src/transaction-manager/`). That starts a managed transaction for the request; without it, a request that changes entities writes nothing (no scope flushes).
- Outside HTTP (CLI/services), use `TransactionProviderService.createManaged(async (em) => …)` when a transaction is needed. A nested call is a savepoint; the outer scope's pending changes are flushed before it opens, so a failing nested scope never loses them.
- After-commit work: `EventRegisterCallbackService.registerEventCallBacks(callback)` queues the callback on the innermost managed scope (run when that scope commits, dropped when it rolls back); outside a scope it runs immediately. No transaction is passed around.

## Events

- Register every event name in `src/system-events/system-events.ts` as a `SystemEvents` enum member. No ad-hoc string event names.
- Prefer namespaced values (e.g. `global.self.health-status`).
- Emit/listen with `SystemEvents` + `EventEmitter2` / `@OnEvent`.
- Cluster IPC: if a command should become an event, map it in `CommandToSystemEvent`.

### Event classes

- Path: `<module>/events/*.event.ts` (e.g. `src/user/events/user-created.event.ts`)
- Class: PascalCase + `Event` (e.g. `UserCreatedEvent`)
- Emit typed payloads; handlers type the payload as that class.

### Listeners

- Path: `<module>/listeners/*.listener.ts` (e.g. `user-created.listener.ts`)
- Put `@OnEvent` handlers only in listener classes — not in `*.service.ts`.
- Register listeners in the owning module `providers`.

### Record-change events

Emit create/update/delete events only via:

1. **Entity subscribers** (`<module>/subscribers/*.subscriber.ts`, e.g. `src/user/subscribers/user.subscriber.ts`): an `@Injectable()` implementing `EventSubscriber` that registers itself with `em.getEventManager().registerSubscriber(this)` in its constructor and is listed in the owning module's `providers`. `afterCreate` / `afterUpdate` / `afterDelete` run at flush, inside the transaction: never emit there, queue `eventEmitter.emitAsync(...)` with `EventRegisterCallbackService.registerEventCallBacks`. Decide transitions with `changedFields` / `changedTo` (`src/databases/subscribers/change-set.ts`).
2. **Repositories**, for bulk native writes (`nativeUpdate`, `nativeDelete`, `insertMany`), which do not reach subscribers.

Entity hooks (`@BeforeCreate`, `@BeforeUpdate`) are for pure entity logic without services (normalising a value, a default).

When after-commit emission is required, register it with `registerEventCallBacks(callback)` inside the managed transaction. Outside one, callbacks run immediately; the returned executioner only gives access to the result (no need to call it). Failing callbacks are logged, never unhandled.

## API resources

API controllers must not return raw unshaped entities to clients.

- `@UseInterceptors(ResourceConversionInterceptor)` on API controllers.
- Resources: `src/resources/api/<version>/<entity>/` (e.g. `v1/user/user.resource.ts`).
- Extend `BaseResource`; expose fields with `@Expose()` (+ `@ApiProperty` as needed).
- Paginated lists: `*-paginated.resource.ts` extending `PaginationResource` (`src/resources/pagination.resource.ts`), with `@Type(() => EntityResource)` on `items`.
- Default `@ResourceMap(EntityResource)` on the **controller**; override on the **method** when needed (e.g. paginated index). Method-level wins.
- Controllers return domain/repo results; the interceptor converts via the mapped resource class.
- Do not manually construct API response envelopes when the existing resource/interceptor infrastructure already handles the response shape.
- Do not expose database internals or sensitive fields unless explicitly represented by the API resource.

## API compatibility

- Treat existing API contracts as stable unless the task explicitly requires a breaking change.
- Before modifying an existing endpoint, inspect its DTOs, resources, tests, and related consumers where available.
- Do not unnecessarily rename/remove response fields, change parameter semantics, HTTP methods, or response behavior.
- Prefer backward-compatible changes when possible.
- Use the existing API versioning conventions when an incompatible API contract must be introduced.

## API data access

- All database access must go through repositories.
- Avoid N+1 queries, unbounded collection queries, and loading large datasets into memory.
- Collection endpoints should use the existing pagination, filtering, and query patterns: a repository method calling `paginate(em, Entity, where, PageRequest, { orderBy })` (always an `orderBy`; `paginateQuery(qb, PageRequest)` for a QueryBuilder; both in `src/databases/query/pagination.ts`) with `PaginationQueryDto` (`page`, `offset`, at most `MAX_PAGE_SIZE`), returned as a `Page` that `PaginationResource` shapes.
- Load relations with `populate` in the repository query (one query per relation, never per row). Filter on relations with `$some` / `$none`; `whereExists` / `whereNotExists` (`src/databases/query/where-exists.ts`) for correlated conditions a relation filter cannot express. Reusable conditions are named `@Filter`s on the entity (`filters: { active: true }`).
- Do not invent endpoint-specific query parameter conventions when an established project convention exists.
- Filtering, sorting, and pagination should be performed at the repository/database layer rather than by loading large datasets into application memory.

## Templates

- Twig only (`.twig`) under `views/` (`layouts/`, `partials/`, `emails/`, feature folders).
- Use `{% extends %}` / `{% include %}` / `{% block %}`.
- Render web pages via the view engine (`@Render`); render mail via Mailables (see "Mail").

## Mail

- Send through `MailService.send(MailableClass, { to, data })` (thin facade over `@nestjs/mail`); `MailService.render(...)` builds a message without sending.
- One Mailable class per email, flat: `src/mail/mailables/<name>.mail.ts` (a folder of its own only when it gets a unit test, see "Layout"), implementing `Mailable<TData>` and returning `{ subject, template: 'emails/<name>', context }`. Register it in `MailModule` providers.
- Templates are Twig under `views/emails/`, rendered by `TwigTemplateEngine`, so template functions such as `url()` work. The text part is derived from the HTML.
- `MAIL_DRIVER`: `smtp` | `log` (prints, delivers nothing) | `memory` (tests). `MAIL_FROM_ADDRESS` must be a full address (validated at boot).
- Mail that must only go out after a commit is sent from a listener scheduled with `EventRegisterCallbackService.registerEventCallBacks(callback)` inside the managed transaction. No outbox/queue.
- Tests assert on `InMemoryMailTransport` (`app.get(MailTransport)`, `assertSent({ to, subject })`).

## File storage

- `@nestjs/storage` disks, named by the `StorageDisks` enum (never bare strings): `private` (default; reachable only through signed, expiring links) and `public` (`disk.url(key)`). Inject with `StorageDisk` (default), `@InjectDisk(StorageDisks.Public)` or `Storage.disk(name)`.
- `STORAGE_DRIVER=local` (folders under `storage/app`, private links served by `GET /files/:disk`, public files under `/storage` with a sandbox CSP) or `s3` (one S3-compatible bucket with `private/` and `public/` prefixes; links are presigned).
- Uploads: validate in the DTO with `nestjs-form-data` (`@FormDataRequest()`, `@IsFile()`, `@MaxFileSize()`, `@HasMimeType(types, MetaSource.bufferMagicNumber)` — magic bytes, not the client's content type), then `await FileStorageService.store(dto.file, { disk, prefix })` inside the request (the temp file is deleted when the handler ends). Keys are UUIDs; never use the client's file name as a path. Import `FileManagementModule` for `FileStorageService`.
- Storage errors are mapped to HTTP statuses by the global `StorageErrorFilter`.
- Tests get `InMemoryDisk`s with the same names (`STORAGE_MODULE_OPTIONS` override in `basicE2eSetup`).

## Entities

- Place under `src/databases/entities/` (domain subfolders allowed, e.g. `oauth/`), named `*Entity` in `*.entity.ts`. Extend `BaseEntity` (bigint id as a number, timestamps) or `TimestampedEntity` (own primary key).
- Register in `src/databases/entities/default-connection-entities.ts`. **Registration is required**: entities are not discovered from a folder glob.
- Scalar properties keep the column names (snake_case). Foreign keys are relations (`client!: Ref<ClientEntity>`), never `*_id` scalars; name constraints and indexes explicitly (`foreignKeyName`, `index`) so `migration:check` stays clean. Keep relation thunks (`() => X`).
- An entity change needs a migration: write it with `migration:make`, run it, and `migration:check` must be clean (CI runs it).

## Repositories

- All repositories live under `src/repositories/` (folder-per-class, e.g. `user/user.repository.ts` → `UserRepository`), are registered in `RepositoriesModule`, and **must be exported** from that module.
- There is no base repository: each is a plain injectable that injects the context `EntityManager` (`private readonly em: EntityManager`) and exposes only the methods its callers need. Use the conventional names where they fit a single entity (`find` → null, `findOrFail` → 404, `create`); in a repository that handles more than one entity, or where the plain name would be vague, name the method after the entity or the use (`findPasskeyOrFail`, `createClient`, `findForActiveState`). Repository methods change entities and return them; they do not flush (see "Transactions"). Exception: `MfaRepository` and `PasskeyRepository` write with single SQL statements run at once (`em.getKysely({ type: 'write' })`, joined to the context transaction when there is one), because the package relies on them being atomic.
- A repository may own one or more entities that belong to the same flow (e.g. `User` and `UserProfile` in `UserRepository`). Closely related data stays together; separate concerns get their own repository (e.g. user addresses → `UserAddressRepository`).
- A repository may inject another repository to delegate or reuse logic. Prefer **downflow** dependencies (higher-level / aggregating repos depend on more focused ones) so `forwardRef` stays rare.
- All database calls go through repositories. Controllers, services, grant types, validators, etc. must not use the `EntityManager`, entities' query APIs or SQL directly. `sequelize` / `umzug` imports fail lint (neither is a dependency).

## Migrations & CLI

- Migration files: `src/databases/migrations/`
- Run all app commands through: `npm run app:command -- <command> [options]`
- Migration-related commands (implementations under `src/cli-commands/commands/`):
  - `migration:make <name>` — an empty migration `src/databases/migrations/<timestamp>-<name>.ts` to fill in by hand
  - `migration:run` — every pending migration, in one transaction (all or nothing)
  - `migration:rollback [--till N]` — roll back the last migration, or the last N
  - `migration:refresh` — drop every table and re-run every migration (development only)
  - `migration:status` — list every migration as `up`, `pending` or `missing` (recorded in `mikro_orm_migrations`, file gone); read-only
  - `migration:check` — exit 1 and print the SQL when the migrated database does not match the entities (a migration is missing); read-only. Tables no entity maps are not reported.
- **Migrations are written by hand; entities never generate them** and never decide what a table looks like. Flow: `migration:make <name>` → write `up()` and an exact `down()` → `migration:run` → `migration:check` must be clean (CI runs it). Change the entity in the same commit.
- A migration is a class extending `BaseMigration` (`src/databases/base-migration/`), run by MikroORM's migrator (`@mikro-orm/migrations`, `MigratorService`):
  - `this.schema` is Kysely's schema builder (`createTable`, `alterTable`, `createIndex`, `addForeignKeyConstraint`, …), portable across the SQL databases MikroORM supports; give column types explicitly (`'varchar(255)'`, `'timestamptz'`);
  - `this.db` runs queries; ``sql`...`.execute(this.db)`` (`sql` from `kysely`) runs what the builder cannot express, with interpolated values bound as parameters;
  - every step runs in the migration's transaction, in the order written. Never use `addSql()`: its queries run after `up()` returns, out of order with the builder;
  - name constraints and indexes explicitly (`<table>_<column>` for indexes, `<table>_<column>_<referenced table>_fk` for foreign keys), matching the entity's `foreignKeyName` / `index`.
- Migration commands fail on a database that does not exist (MikroORM's migrator would otherwise create it): create it with `database:create`.
- `database:create` / `database:drop` run on the `postgres` maintenance database without booting the app (`DatabaseCommandsModule`, config only); `database:create` is a no-op when the database exists, `database:drop` fails while other sessions are connected.

- `app:generate-secret` — generate `APP_SECRET` into the env file. Works without an existing secret (runs outside the app config). `--show` prints one without writing; replacing an existing secret needs `--force` and logs out all sessions, breaks values encrypted with it and invalidates derived signed links.
- Also prefer CLI for create/drop database, seeders, oauth helpers, `route:list` — see that folder for `@Command` names rather than inventing scripts.

### Adding CLI commands / seeders

- Commands use [`nest-commander`](https://docs.nestjs.com/recipes/nest-commander). Per command, folder-per-class under `src/cli-commands/commands/<name>/`:
  - `<name>.command.ts` — a thin `@Command({ name, arguments, description })` class extending `CommandRunner`; positional args arrive in `run(params)`, flags via `@Option({ flags })` parser methods (parse/validate types there, e.g. numbers).
  - `<name>.service.ts` — the logic, so it stays testable without the CLI.
- **Register both** in `src/cli-commands/cli-commands.module.ts` `providers` (file alone is not enough).
- `src/cli.ts` runs commands through `HttpCommandFactory` (full HTTP app, not a bare application context) so commands such as `route:list` can use HTTP infrastructure. Exceptions: `STANDALONE_COMMANDS` (no config: secret and key generation) and `DATABASE_COMMANDS` (config only). A failing command exits with code 1.
- Commands that use repositories run their work in `TransactionProviderService.createManaged(...)` (the CLI has no request context). Seeders get one managed transaction each from `SeederService`.
- Seeders: extend the seeder base under `src/cli-commands/seeders/`, wire into seeder maps / `SeederService` inputs.

## Environment / config

- Group env vars in `src/environment/configs/` and load via `EnvironmentModule`.
- Types in `src/environment/environment-types.interface.ts`.
- App code uses `ConfigService` (e.g. `getOrThrow<SystemConfig>('system')`), not `process.env`.
- `process.env` only in config loaders; any exception in app code needs an explicit justifying comment.

## Testing Strategy

- **Prioritize E2E/API integration tests** for user-facing features, API workflows, authentication/authorization, and database behavior. Prefer testing through the actual NestJS HTTP layer and a real test database where practical.
- Before adding tests, **inspect existing tests and follow the repository's established testing patterns**. Extend existing tests when appropriate rather than creating duplicate coverage.
- Do **not** add unit tests for trivial controllers, CRUD wrappers, repository delegation, DTOs, or NestJS framework wiring.
- Add **unit tests for complex isolated business logic** such as calculations, algorithms, ranking, permissions, transformations, and edge cases.
- When a feature contains both API behavior and complex business logic, use **E2E/integration tests for the workflow + unit tests for the complex logic**.
- Tests should verify **observable behavior rather than implementation details** and avoid unnecessary mocking.
- When fixing a bug, **add a regression test** — preferably E2E/integration if the bug is observable through an API, otherwise a focused unit test.
- **Never change or remove an existing test merely to make a new implementation pass.** If expected behavior has intentionally changed, verify the requirement first and update the test accordingly.
- After making changes, run the **most relevant tests first**, then the broader test suite when practical.
- Do not optimize for test count or coverage percentage; optimize for **regression protection, confidence, and maintainability**.

### Test setup (Vitest)

- Globals (`describe`, `it`, `expect`) are on; import `vi` from `vitest` explicitly. Spies on named ESM imports of Node built-ins do not work: assert real behaviour or inject the dependency.
- E2E: `const [app] = await basicE2eSetup()` (mirrors `main.ts`); close it in `afterAll`. Pass `rootModule` to add test-only controllers (see `test/*/…-probe.module.ts`) instead of adding endpoints to the app for tests.
- Wrap DB work in `managedTransaction(app, async (em) => …)`: one transaction per test, always rolled back. Requests made inside it (they share the test transaction's context), factories and direct `em` calls all join it; no `transaction` argument needed. Check what a request wrote through the callback's `em` after `em.clear()` (a fork is outside the transaction).
- Factories live in `test/factories/`: they create through repositories and flush (`userFactory(app, { password })` hashes the password, `clientFactory(app, grantType)`).
- `test/e2e-env.ts` forces the in-memory mail transport, a valid sender and the memory session store; `basicE2eSetup` uses in-memory storage disks and a throwaway 4096-bit RS512 key pair (`jwtOptionsForKeys`). Tests never touch real mail, `storage/` or the developer's keys.

## API Implementation Workflow

When adding or modifying an API:

1. Inspect similar existing controllers/endpoints and follow their established patterns.
2. Identify the DTO, route parameter pipe, guard, service/use case, repository, resource, and tests involved.
3. Reuse existing infrastructure and conventions rather than creating parallel patterns.
4. Keep the controller thin and put business logic in the appropriate service.
5. Add or update E2E/API integration coverage for significant behavior.
6. Preserve existing API behavior unless the task explicitly requires changing it.
7. Run the relevant tests and verify that existing behavior has not been unintentionally changed.
