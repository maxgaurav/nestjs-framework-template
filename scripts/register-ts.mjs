/**
 * Runs the TypeScript sources directly, without a build (the ts-node replacement for
 * `app:command` and `tinker`): `node --import ./scripts/register-ts.mjs src/cli.ts`.
 *
 * Nothing is written to disk, so a running `dist/` process is never touched.
 *
 * - load: project `.ts` files are compiled in memory with oxc (rolldown's transformSync,
 *   the same transformer Vitest uses), with legacy decorators and `design:*` metadata
 *   for Nest DI. Node's built-in type stripping cannot handle decorators.
 * - resolve: ESM sources import `./x.js`; when the parent is a `.ts` file and `./x.ts`
 *   exists, that file is loaded instead.
 * - helpers: oxc emits `babelHelpers.decorate(...)` calls in `External` helper mode (the
 *   alternative imports `@oxc-project/runtime`, which is not installed). The three
 *   decorator helpers are defined below, equivalent to tslib's `__decorate`,
 *   `__metadata` and `__param` that `tsc` emits for `dist/`.
 *
 * Transpile only, no type check: run `npm run typecheck` for that.
 */
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'rolldown/experimental';

const decoratorHelpers = {
  decorate(decorators, target, key, desc) {
    const c = arguments.length;
    let r =
      c < 3
        ? target
        : desc === null
          ? (desc = Object.getOwnPropertyDescriptor(target, key))
          : desc;
    if (typeof Reflect === 'object' && typeof Reflect.decorate === 'function') {
      r = Reflect.decorate(decorators, target, key, desc);
    } else {
      for (let i = decorators.length - 1; i >= 0; i--) {
        const d = decorators[i];
        if (d) {
          r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
        }
      }
    }
    if (c > 3 && r) {
      Object.defineProperty(target, key, r);
    }
    return r;
  },
  decorateMetadata(metadataKey, metadataValue) {
    if (typeof Reflect === 'object' && typeof Reflect.metadata === 'function') {
      return Reflect.metadata(metadataKey, metadataValue);
    }
    return undefined;
  },
  decorateParam(paramIndex, decorator) {
    return (target, key) => decorator(target, key, paramIndex);
  },
};
globalThis.babelHelpers = decoratorHelpers;

const isProjectTs = (url) =>
  url.startsWith('file:') &&
  url.endsWith('.ts') &&
  !url.endsWith('.d.ts') &&
  !url.includes('/node_modules/');

registerHooks({
  resolve(specifier, context, nextResolve) {
    const { parentURL } = context;
    if (
      parentURL &&
      isProjectTs(parentURL) &&
      /^\.{1,2}\//.test(specifier) &&
      specifier.endsWith('.js')
    ) {
      const tsUrl = new URL(specifier.replace(/\.js$/, '.ts'), parentURL);
      if (existsSync(fileURLToPath(tsUrl))) {
        return { url: tsUrl.href, format: 'module', shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },

  load(url, context, nextLoad) {
    if (!isProjectTs(url)) {
      return nextLoad(url, context);
    }
    const filename = fileURLToPath(url);
    const result = transformSync(filename, readFileSync(filename, 'utf8'), {
      lang: 'ts',
      sourceType: 'module',
      decorator: { legacy: true, emitDecoratorMetadata: true },
      helpers: { mode: 'External' },
      sourcemap: true,
    });
    if (result.errors.length > 0) {
      const messages = result.errors.map((error) => error.message).join('\n');
      throw new SyntaxError(`${filename}\n${messages}`);
    }
    for (const [, helper] of result.code.matchAll(/babelHelpers\.(\w+)/g)) {
      if (!(helper in decoratorHelpers)) {
        throw new Error(
          `${filename} needs the oxc helper "${helper}"; add it to scripts/register-ts.mjs`,
        );
      }
    }
    const map = Buffer.from(JSON.stringify(result.map)).toString('base64');
    return {
      format: 'module',
      source: `${result.code}\n//# sourceMappingURL=data:application/json;base64,${map}`,
      shortCircuit: true,
    };
  },
});
