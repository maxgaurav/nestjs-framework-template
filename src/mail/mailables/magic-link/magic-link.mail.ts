import { Injectable } from '@nestjs/common';
import type { Mailable, MailTemplateContent } from '@nestjs/mail';

export interface MagicLinkMailData {
  link: string;
  expiresInMinutes: number;
}

/** "Email me a sign-in link" on the authorization page */
@Injectable()
export class MagicLinkMail implements Mailable<MagicLinkMailData> {
  render(data: MagicLinkMailData): MailTemplateContent {
    return {
      subject: 'Your sign-in link',
      template: 'emails/magic-link',
      context: data,
    };
  }
}
