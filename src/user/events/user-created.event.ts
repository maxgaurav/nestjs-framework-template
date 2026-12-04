/**
 * A user was created and the transaction that created it committed
 */
export class UserCreatedEvent {
  constructor(
    public readonly userId: number,
    public readonly email: string,
  ) {}
}
