//@ts-check
// Bundles the playground: dist/page.js (the editor), dist/frame.js (the presentation) and
// dist/worker.js, the language server of the VS Code extension for a web worker. Its source stays
// as it is; Node's modules are replaced by the stand-ins in src/node.
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { workspaceSources } from '../extension/workspace-sources.mjs';

const here = (/** @type {string} */ file) => fileURLToPath(new URL(file, import.meta.url));

/** Node's modules, with and without `node:` */
const NODE_MODULES = {
  fs: here('src/node/fs.ts'),
  'fs/promises': here('src/node/fs-promises.ts'),
  path: 'path-browserify',
  url: here('src/node/url.ts'),
  crypto: here('src/node/crypto.ts'),
  worker_threads: here('src/node/worker-threads.ts'),
};

/** @satisfies {esbuild.BuildOptions} */
const common = {
  absWorkingDir: here('.'),
  outdir: 'dist',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  // Effect and Langium show names in their messages
  keepNames: true,
  // Also for the libraries of the other packages: one copy of each
  nodePaths: [here('node_modules')],
  plugins: [workspaceSources],
};

const worker = esbuild.build({
  ...common,
  entryPoints: ['src/worker.ts'],
  alias: {
    ...Object.fromEntries(
      Object.entries(NODE_MODULES).flatMap(([name, file]) => [
        [name, file],
        [`node:${name}`, file],
      ])
    ),
    'vscode-languageserver/node': here('src/node/languageserver.ts'),
  },
  inject: [here('src/node/globals.ts')],
});

const page = esbuild.build({
  ...common,
  entryPoints: { page: 'src/page/main.ts', frame: 'src/page/frame.ts' },
  // The files that the playground starts with
  loader: { '.eligian': 'text', '.html': 'text', '.css': 'text' },
  // GSAP is not on the website: a program that uses it says so
  alias: { gsap: here('../extension/media/gsap-shim.cjs') },
});

const results = await Promise.all([worker, page]);

// `import * as fs` with a function that the stand-in does not have is only a warning for esbuild,
// and an error on the website
if (results.some(({ warnings }) => warnings.length > 0)) process.exit(1);
