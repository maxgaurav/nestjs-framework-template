/**
 * A sign-in link was requested and its row committed: the listener mails it. Carries the plain
 * token, which exists nowhere else (the table keeps its hash).
 */
export class MagicLinkRequestedEvent {
  constructor(
    public readonly email: string,
    public readonly url: string,
    public readonly expiresInMinutes: number,
  ) {}
}
