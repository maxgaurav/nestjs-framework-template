import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type SessionStore,
} from '@nestjs/authentication';

const unused = (): never => {
  throw new Error(
    '@nestjs/authentication sessions are not used here: users sign in on the authorization page ' +
      '(AuthorizationCompletionService), and MfaService / PasskeyService are only checkers',
  );
};

/**
 * The package counts its `sessions` store as needed by `mfa` and `passkey` (its own sign-in
 * flow), and refuses to boot in production without one. We never call that flow: this store
 * fails every call instead of silently keeping sessions in memory.
 */
@Injectable()
export class UnusedSessionStore implements SessionStore {
  constructor(storage: AuthenticationStorage) {
    storage.registerSource({ sessions: this });
  }

  getSession = unused;
  createSession = unused;
  touchSession = unused;
  deleteSession = unused;
  listUserSessions = unused;
  deleteUserSessions = unused;
}
