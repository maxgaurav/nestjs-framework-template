import { Agent, createServer, get, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { HttpAdapterHost } from '@nestjs/core';
import { HttpDrainService } from './http-drain.service.js';

describe('HttpDrainService', () => {
  let server: Server;
  let agent: Agent;
  let drain: HttpDrainService;

  beforeEach(async () => {
    // A slow handler: one response sent whole at the end, one streamed (headers already sent)
    server = createServer((req, res) => {
      if (req.url === '/stream') {
        res.writeHead(200);
        res.write('a');
        setTimeout(() => res.end('b'), 300);
        return;
      }
      setTimeout(() => res.end('ok'), 300);
    });
    drain = new HttpDrainService(new HttpAdapterHost());
    drain.track(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    agent = new Agent({ keepAlive: true });
  });

  afterEach(() => {
    agent.destroy();
    server.closeAllConnections();
    server.close();
  });

  const request = (path: string) =>
    new Promise<IncomingMessage>((resolve, reject) => {
      const { port } = server.address() as AddressInfo;
      get({ port, path, agent }, (res) => {
        res.resume();
        res.on('end', () => resolve(res));
      }).on('error', reject);
    });

  const closeServer = () =>
    new Promise<number>((resolve) => {
      const startedAt = Date.now();
      server.close(() => resolve(Date.now() - startedAt));
    });

  it('keeps connections alive while not shutting down', async () => {
    const res = await request('/');
    expect(res.headers.connection).toBe('keep-alive');
  });

  it('finishes in-flight requests and ends their keep-alive connections once draining', async () => {
    const inFlight = [request('/'), request('/')];
    await new Promise((resolve) => setTimeout(resolve, 50));

    drain.startDraining();
    const closed = closeServer();

    for (const res of await Promise.all(inFlight)) {
      expect(res.statusCode).toBe(200);
      expect(res.headers.connection).toBe('close');
    }
    // Without draining, the keep-alive connections would hold the server open for 5 s
    expect(await closed).toBeLessThan(1000);
  });

  it('finishes a response that was already streaming when draining started', async () => {
    const streamed = request('/stream');
    await new Promise((resolve) => setTimeout(resolve, 50));

    drain.startDraining();
    void closeServer();

    const res = await streamed;
    expect(res.statusCode).toBe(200);
  });
});
