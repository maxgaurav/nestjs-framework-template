import { Injectable, Logger } from '@nestjs/common';
import { ClientRepository } from '../../../../repositories/client/client.repository.js';
import { GrantTypes } from '../../../../auth/grant-types/grant-type-implementation.js';
import { UseCls } from 'nestjs-cls';

@Injectable()
export class GenerateClientService {
  constructor(
    private readonly clientRepo: ClientRepository,
    private logger: Logger,
  ) {}

  @UseCls<[...args: any[]]>({
    generateId: true,
    idGenerator: () => crypto.randomUUID(),
    setup: (cls) => cls.set('type', 'COMMAND'),
  })
  public async generateClient(name: string, grantType: GrantTypes) {
    this.logger.debug('Generating client', 'CliCommandModule');
    this.logger.debug(`Name provided: ${name}`, 'CliCommandModule');
    this.logger.debug(`Grant Type provided: ${grantType}`, 'CliCommandModule');
    const client = await this.clientRepo.create(name, grantType);
    this.logger.log(
      {
        clientId: client.id,
        clientSecret: client.secret,
        grantType: client.grant_type,
      },
      'Client',
    );
  }
}
