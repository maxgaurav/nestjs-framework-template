import { Command, CommandRunner } from 'nest-commander';
import { DropPreviousKeyService } from './drop-previous-key.service.js';

@Command({
  name: 'oauth:keys:drop-previous',
  description:
    'Delete the public key kept by oauth:generate-keys --rotate: tokens it signed stop working after the app restarts',
})
export class DropPreviousKeyCommand extends CommandRunner {
  constructor(private readonly service: DropPreviousKeyService) {
    super();
  }

  async run(): Promise<void> {
    const dropped = await this.service.dropPreviousKey();
    console.log(
      dropped
        ? `Deleted ${dropped}. Restart the app: tokens signed with that key stop working.`
        : 'There is no previous key to drop.',
    );
  }
}
