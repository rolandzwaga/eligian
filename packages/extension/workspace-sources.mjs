//@ts-check
import { fileURLToPath } from 'node:url';

/**
 * The workspace packages from their TypeScript sources, as in the CLI. Their built files are bundles
 * with a Langium of their own; with that and the one the server imports there were two, and the one
 * did not know the other's OperationCancelled: a cancelled request became an error message.
 *
 * Also for the playground (packages/playground), which bundles the language server for a browser.
 */
const WORKSPACE_SOURCES = {
  '@eligian/language': '../language/src/index.ts',
  '@eligian/language/css-check': '../language/src/css/css-check.ts',
  '@eligian/language/eligius-lint': '../language/src/compiler/eligius-lint.ts',
  '@eligian/language/errors': '../language/src/errors/index.ts',
  '@eligian/shared-utils': '../shared-utils/src/index.ts',
  '@eligian/shared-utils/language-code': '../shared-utils/src/language-code.ts',
  '@eligian/shared-utils/message-relay': '../shared-utils/src/message-relay.ts',
  '@eligian/shared-utils/translation-keys': '../shared-utils/src/translation-keys.ts',
  '@eligian/shared-utils/program-scan': '../shared-utils/src/program-scan.ts',
};

/** @type {import('esbuild').Plugin} */
export const workspaceSources = {
  name: 'workspace-sources',
  setup(build) {
    build.onResolve({ filter: /^@eligian\// }, args => {
      const source = WORKSPACE_SOURCES[args.path];
      return source
        ? { path: fileURLToPath(new URL(source, import.meta.url)) }
        : { errors: [{ text: `No source entry for the workspace import '${args.path}'` }] };
    });
  },
};
