import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { SystemEvents } from '../../system-events/system-events.js';
import { MagicLinkRequestedEvent } from '../events/magic-link-requested.event.js';
import { MailService } from '../../mail/services/mail/mail.service.js';
import { MagicLinkMail } from '../../mail/mailables/magic-link/magic-link.mail.js';

/**
 * Mails a sign-in link. Not awaited by the request: the answer must not take longer when the
 * email belongs to an account (that would tell who has one).
 */
@Injectable()
export class MagicLinkRequestedListener {
  private readonly logger = new Logger(MagicLinkRequestedListener.name);

  constructor(private readonly mail: MailService) {}

  @OnEvent(SystemEvents.MagicLinkRequested)
  public handle(event: MagicLinkRequestedEvent): void {
    this.mail
      .send(MagicLinkMail, {
        to: event.email,
        data: { link: event.url, expiresInMinutes: event.expiresInMinutes },
      })
      .catch((error: unknown) =>
        this.logger.error('The sign-in link could not be mailed', error),
      );
  }
}
