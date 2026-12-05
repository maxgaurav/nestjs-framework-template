import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomBytes, randomUUID } from 'node:crypto';
import { UserRepository } from '../../../repositories/user/user.repository.js';
import { MagicLinkRepository } from '../../../repositories/magic-link/magic-link.repository.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { EventRegisterCallbackService } from '../../../common/services/event-register-callback/event-register-callback.service.js';
import { UrlBuilderService } from '../../../url-management/services/url-builder/url-builder.service.js';
import { SystemEvents } from '../../../system-events/system-events.js';
import { MagicLinkRequestedEvent } from '../../events/magic-link-requested.event.js';
import { SignInExpiredError } from '../../errors/sign-in-expired/sign-in-expired.error.js';
import {
  AuthorizationSignInService,
  type AuthorizationOutcome,
  type AuthorizationSession,
} from '../authorization-sign-in/authorization-sign-in.service.js';

/** How long a sign-in link works */
export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;

/**
 * "Email me a sign-in link" on the authorization page. The link works once, for 15 minutes, and
 * only in the browser that asked: its id is kept in that browser's session, its token is in the
 * email. A link opened elsewhere (another browser, a mail scanner) is refused and not used up.
 */
@Injectable()
export class AuthorizationMagicLinkService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly links: MagicLinkRepository,
    private readonly signIn: AuthorizationSignInService,
    private readonly transactions: TransactionProviderService,
    private readonly callbacks: EventRegisterCallbackService,
    private readonly events: EventEmitter2,
    private readonly urlBuilder: UrlBuilderService,
  ) {}

  /**
   * Mails a link when the email has an account. The session and the answer are the same either
   * way, so the page does not tell who has an account.
   */
  public async request(
    session: AuthorizationSession,
    email: string,
  ): Promise<void> {
    if (!session.authorizationRequest) {
      throw new SignInExpiredError();
    }
    const linkId = await this.transactions.createManaged(async () => {
      const user = await this.userRepo.findByEmail(email);
      if (!user) {
        return randomUUID();
      }
      const token = randomBytes(32).toString('base64url');
      const link = await this.links.createFor(user, token, MAGIC_LINK_TTL_MS);
      const event = new MagicLinkRequestedEvent(
        user.email,
        this.urlBuilder.url('oauth/authorization/magic-link/:token', {
          pathParameters: { token },
        }),
        MAGIC_LINK_TTL_MS / 60_000,
      );
      this.callbacks.registerEventCallBacks(() =>
        this.events.emitAsync(SystemEvents.MagicLinkRequested, event),
      );
      return link.id;
    });
    session.authorizationMagicLink = { linkId, email, createdAt: Date.now() };
  }

  /** The address the page says a link went to, while one is pending in this browser */
  public pendingEmail(session: AuthorizationSession): string {
    const pending = session.authorizationMagicLink;
    if (!pending || !session.authorizationRequest) {
      throw new SignInExpiredError();
    }
    return pending.email;
  }

  /** The link was opened: the MFA step or the code, as for any first factor */
  public async consume(
    session: AuthorizationSession,
    token: string,
  ): Promise<AuthorizationOutcome> {
    const authorization = session.authorizationRequest?.request;
    const pending = session.authorizationMagicLink;
    if (!authorization || !pending) {
      throw new SignInExpiredError(
        'This sign-in link cannot be used here: open it in the browser where you asked for it, or start again from the application',
      );
    }
    const userId = await this.links.consume(pending.linkId, token);
    if (userId === null) {
      throw new SignInExpiredError(
        'This sign-in link expired or was used already: start again from the application',
      );
    }
    session.authorizationMagicLink = undefined;
    const user = await this.userRepo.findOrFail(userId);
    return this.signIn.signedIn(user, authorization, session, {
      secondFactor: false,
    });
  }
}
