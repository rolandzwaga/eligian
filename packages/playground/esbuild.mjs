//@ts-check
// Bundles the playground: dist/page.js (the editor), dist/frame.js (the presentation) and
// dist/worker.js, the language server of the VS Code extension for a web worker. Its source stays
// as it is; Node's modules are replaced by the stand-ins in src/node.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { workspaceSources } from '../extension/workspace-sources.mjs';

const here = (/** @type {string} */ file) => fileURLToPath(new URL(file, import.meta.url));

/** Node's modules, with and without `node:` */
const NODE_MODULES = {
  fs: here('src/node/fs.ts'),
  'fs/promises': here('src/node/fs-promises.ts'),
  module: here('src/node/module.ts'),
  path: 'path-browserify',
  url: here('src/node/url.ts'),
  crypto: here('src/node/crypto.ts'),
  worker_threads: here('src/node/worker-threads.ts'),
};

/** What src/page/gsap.ts loads, and which plugins there are for src/packages.ts */
const gsapFolder = here('../../node_modules/gsap/');
const hashOf = (/** @type {string} */ file) =>
  `sha384-${createHash('sha384').update(readFileSync(file)).digest('base64')}`;
const gsap = {
  version: JSON.parse(readFileSync(`${gsapFolder}package.json`, 'utf8')).version,
  files: Object.fromEntries(
    readdirSync(`${gsapFolder}dist`)
      .filter(name => name.endsWith('.min.js'))
      .map(name => [name.replace('.min.js', ''), hashOf(`${gsapFolder}dist/${name}`)])
  ),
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
  define: { GSAP: JSON.stringify(gsap) },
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
  // src/page/gsap.ts loads it when a program uses it
  alias: { gsap: here('../extension/media/gsap-shim.cjs') },
});

const results = await Promise.all([worker, page]);

// `import * as fs` with a function that the stand-in does not have is only a warning for esbuild,
// and an error on the website
if (results.some(({ warnings }) => warnings.length > 0)) process.exit(1);
