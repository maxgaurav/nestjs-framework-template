import { repl } from '@nestjs/core';
import { MikroORM } from '@mikro-orm/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const server = await repl(AppModule);
  const get = server.context['get'] as <T>(
    token: abstract new (...args: never[]) => T,
  ) => T;
  const orm = get(MikroORM);
  // A REPL is one long-lived session: repositories use the global EntityManager here. Writes go
  // to the database on em.flush(); em.clear() forgets loaded entities to read fresh data.
  orm.config.set('allowGlobalContext', true);
  server.context['em'] = orm.em;
}
bootstrap().catch((err) => {
  console.error(err);
});
