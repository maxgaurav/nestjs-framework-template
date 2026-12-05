import { ConnectionNames } from '../databases/connection-names.js';
import type { SmtpTransportOptions } from '@nestjs/mail';
import { SessionOptions } from 'express-session';

export interface SystemConfig {
  port: number;
  url: string;
  secret: string;
  maxHeapMemory: number;
  maxRssMemory: number;
  debug: boolean;
  checkMemory: boolean;
  /** `NODE_ENV=production` */
  production: boolean;
}

export interface MfaConfig {
  /** TOTP secret encryption keys, newest first (`MFA_ENCRYPTION_KEY`, then the previous ones) */
  encryptionKeys: string[];
  /** Shown in authenticator apps */
  issuer: string;
}

export interface PasskeyConfig {
  /** WebAuthn relying party id; null: the host of APP_URL */
  rpId: string | null;
  rpName: string;
  /** Origins passkeys are used from; empty: the origin of APP_URL */
  origins: string[];
}

export interface ClusterConfig {
  enable: boolean;
  cpuMax: number;
  maxWorkerAttempts: number;
  healthCheckConfig: {
    primaryCheckInterval: number;
    auditInterval: number;
    thresholdPercentage: number;
    totalAttempts: number;
  };
}

/** One PostgreSQL server: the primary or a read replica */
export interface DatabaseServerConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  dbName: string;
}

export interface DatabaseConnectionConfig extends DatabaseServerConfig {
  pool: { min: number; max: number };
  /** Offset dates are stored with (`DB_TIMEZONE`, default `+00:00`) */
  timezone: string;
  /** Log every query with its parameters (`DB_DEBUG`) */
  debug: boolean;
  /** Read replicas; reads outside a transaction go to them when there are any */
  replicas: DatabaseServerConfig[];
  /** Migrations next to the running code (`src` or `dist`) */
  migrationDirectory: string;
  /** Where `migration:make` writes new migrations (always `src`) */
  migrationSourceDirectory: string;
}

export interface DatabaseConfig {
  databases: Record<ConnectionNames, DatabaseConnectionConfig>;
}

export interface MailConfig {
  driver: 'smtp' | 'log' | 'memory';
  from: { name: string; address: string };
  retry: number;
  smtp: SmtpTransportOptions;
}

export interface SessionConfig extends Partial<SessionOptions> {
  driver: 'memory' | 'file';
  secret: string;
  secureCookie: boolean;
}

export interface ViewConfig {
  viewPath: string;
  publicPath: string;
  templateCaching: boolean;
}

export interface S3StorageConfig {
  bucket: string;
  region: string;
  endpoint?: string;
  forcePathStyle: boolean;
  /** Unset to fall back to the AWS_* environment credentials */
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

export interface StorageConfig {
  driver: 'local' | 's3';
  /** Local: folder holding the private/ and public/ disks. S3: key prefix in the bucket */
  root: string;
  /** First key signs, every key verifies (rotation); each at least 32 characters */
  signingKeys: string[];
  /** Absolute URL of the route that serves signed links of local disks */
  signedUrlBase: string;
  /** Base URL of the public disk (static route, public bucket or CDN) */
  publicUrl: string;
  s3: S3StorageConfig;
}

export interface CorsConfig {
  origins: string[];
}

export interface RateLimit {
  /** Requests allowed per window */
  limit: number;
  /** Window length in seconds */
  ttlSeconds: number;
}

/** Sign-in rate limits (per process: in-memory storage) */
export interface RateLimitConfig {
  /** `POST /oauth/token`, per IP address */
  tokenPerIp: RateLimit;
  /** `POST /oauth/token`, per `client_id` */
  tokenPerClient: RateLimit;
  /** Authorization page email and password steps, per IP address */
  loginPerIp: RateLimit;
  /** Authorization page email and password steps, per submitted email */
  loginPerEmail: RateLimit;
}

/** argon2id password hashing (RFC 9106) */
export interface PasswordHashingConfig {
  memoryKiB: number;
  passes: number;
  parallelism: number;
  /** Hashes computed at once per process; more wait */
  maxConcurrent: number;
}
