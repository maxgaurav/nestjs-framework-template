export abstract class Seeder {
  /**
   * Main seed action. Runs in a managed transaction of its own: use repositories, no
   * EntityManager or transaction to pass around.
   */
  public abstract seed(): Promise<boolean>;

  [key: string]: any;
}

export interface SeederConstruct {
  new (...args: any): Seeder;
}
