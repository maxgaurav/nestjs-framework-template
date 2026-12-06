import {
  BeforeApplicationShutdown,
  Injectable,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { IncomingMessage, Server, ServerResponse } from 'node:http';
import { setTimeout } from 'node:timers/promises';

const DRAIN_GRACE_MS = 1000;

/**
 * Lets a stopping process (e.g. the old worker of a `pm2 reload`) finish the requests it has
 * without holding keep-alive connections open.
 *
 * `server.close()` (Nest's shutdown) stops accepting connections, closes the idle ones and waits
 * for the rest, but a busy keep-alive connection stays open until it idles out (5 s), and its
 * client may keep sending requests to this process. Once shutdown starts, every response whose
 * headers are not sent yet carries `Connection: close`, so the connection ends with it: clients
 * reconnect to the new process and this one exits as soon as its last response is sent.
 *
 * Idle connections are never destroyed here: a client may be reusing one at that moment, which
 * fails its request with ECONNRESET; the grace period below makes that rare for server.close(). A response already streaming when shutdown starts keeps its
 * connection until the keep-alive timeout (inside pm2's kill_timeout).
 */
@Injectable()
export class HttpDrainService
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly pending = new Set<ServerResponse>();

  private draining = false;

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  public onApplicationBootstrap(): void {
    const server: unknown = this.adapterHost.httpAdapter?.getHttpServer();
    if (server instanceof Server) {
      this.track(server as Server);
    }
  }

  // Runs after every onModuleDestroy and before Nest closes the server. On a signal (pm2 reload,
  // not app.close() in tests) keep serving for a moment: connections in use pick up
  // `Connection: close` and end on their own, leaving few idle ones for server.close() to destroy
  public async beforeApplicationShutdown(signal?: string): Promise<void> {
    this.startDraining();
    if (signal) {
      await setTimeout(DRAIN_GRACE_MS);
    }
  }

  public track(server: Server): void {
    server.on('request', (_req: IncomingMessage, res: ServerResponse) => {
      if (this.draining) {
        res.setHeader('Connection', 'close');
      }
      this.pending.add(res);
      res.once('close', () => this.pending.delete(res));
    });
  }

  public startDraining(): void {
    this.draining = true;
    for (const res of this.pending) {
      if (!res.headersSent) {
        res.setHeader('Connection', 'close');
      }
    }
  }
}
