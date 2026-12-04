import { SequelizeModuleOptions } from '@nestjs/sequelize';
import { ConnectionNames } from '../databases/connection-names.js';
import type { SmtpTransportOptions } from '@nestjs/mail';
import { SessionOptions } from 'express-session';

export interface SystemConfig {
  port: number;
  url: string;
  secret: string;
  encryptHexKey: string;
  maxHeapMemory: number;
  maxRssMemory: number;
  debug: boolean;
  checkMemory: boolean;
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

export interface DatabaseConnectionConfig extends SequelizeModuleOptions {
  migrationDirectory: string;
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

export interface JwtConfig {
  expirationTimeAccessToken: number | null;
  expirationTimeRefreshToken: number | null;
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
