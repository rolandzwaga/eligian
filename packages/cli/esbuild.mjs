//@ts-check
// The `eligian` command (dist/cli.mjs), the one file the npm package runs.
//
// The workspace packages (@eligian/language, @eligian/shared-utils) are not
// published: they are bundled in, from their TypeScript sources, together with
// their own dependencies (Langium, Typir, PostCSS, ...). Only this package's
// `dependencies` stay external: npm installs them, and some must be real files
// at runtime (esbuild's binary; eligius and jquery, which `--bundle` bundles
// into a presentation).
//
//   node esbuild.mjs               development: source maps
//   node esbuild.mjs --production  npm (prepack): minified, names kept, no source maps
//   node esbuild.mjs --watch
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');
const minify = production || process.argv.includes('--minify');

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.join(here, 'package.json'), 'utf-8'));
// The installed eligius, for getCompilerVersion(); a resolution failure fails the build
const eligiusVersion = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve('eligius/package.json'), 'utf-8')
).version;

/** The workspace packages, by import specifier: their TypeScript entry points */
const WORKSPACE_SOURCES = {
  '@eligian/devtools/agent': '../devtools/src/agent/index.ts',
  '@eligian/language': '../language/src/index.ts',
  '@eligian/language/errors': '../language/src/errors/index.ts',
  '@eligian/language/host-types': '../language/src/typing/read-host-types.ts',
  '@eligian/language/mcp': '../language/src/mcp.ts',
  '@eligian/language/program-checks': '../language/src/analysis/program-checks.ts',
  '@eligian/shared-utils': '../shared-utils/src/index.ts',
  '@eligian/shared-utils/gsap': '../shared-utils/src/gsap.ts',
  '@eligian/shared-utils/host-module': '../shared-utils/src/host-module.ts',
  '@eligian/shared-utils/language-code': '../shared-utils/src/language-code.ts',
  '@eligian/shared-utils/message-relay': '../shared-utils/src/message-relay.ts',
  '@eligian/shared-utils/translation-keys': '../shared-utils/src/translation-keys.ts',
  '@eligian/shared-utils/program-scan': '../shared-utils/src/program-scan.ts',
};

/** @type {esbuild.Plugin} */
const workspaceSources = {
  name: 'workspace-sources',
  setup(build) {
    build.onResolve({ filter: /^@eligian\// }, args => {
      const source = WORKSPACE_SOURCES[args.path];
      if (!source) {
        return { errors: [{ text: `No source entry for the workspace import '${args.path}'` }] };
      }
      return { path: path.join(here, source) };
    });
  },
};

const success = watch ? 'Watch build succeeded' : 'Build succeeded';

function getTime() {
  const date = new Date();
  return `[${`${padZeroes(date.getHours())}:${padZeroes(date.getMinutes())}:${padZeroes(date.getSeconds())}`}] `;
}

function padZeroes(i) {
  return i.toString().padStart(2, '0');
}

const plugins = [
  workspaceSources,
  {
    name: 'watch-plugin',
    setup(build) {
      build.onEnd(result => {
        if (result.errors.length === 0) {
          console.log(getTime() + success);
        }
      });
    },
  },
];

// Nothing stale (an old source map) in a published package
if (production) rmSync(path.join(here, 'dist'), { recursive: true, force: true });

// The MCP server's knowledge (dist/docs), in every mode: after the rmSync above,
// so that prepack (build:prod) ships it. A generator failure fails the build.
const generated = spawnSync(
  process.execPath,
  [
    createRequire(import.meta.url).resolve('tsx/cli'),
    'scripts/generate-knowledge.ts',
    '--out',
    'dist/docs',
  ],
  { cwd: here, stdio: 'inherit' }
);
if (generated.status !== 0) {
  console.error(
    `generate-knowledge failed (${generated.error?.message ?? `exit ${generated.status ?? generated.signal}`})`
  );
  process.exit(generated.status || 1);
}

const cliCtx = await esbuild.context({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/cli.mjs',
  bundle: true,
  target: 'ES2022', // ES2022 supports top-level await
  format: 'esm', // ESM format required for top-level await and import.meta
  loader: { '.ts': 'ts' },
  platform: 'node',
  // The versions read by @eligian/language's compiler/version.ts
  define: {
    __ELIGIAN_VERSION__: JSON.stringify(pkg.version),
    __ELIGIUS_VERSION__: JSON.stringify(eligiusVersion),
  },
  // This package's dependencies and their subpaths (eligius/lint, ...)
  // gsap: the presentation's project installs it (its licence); smoke imports it from there
  external: [...Object.keys(pkg.dependencies ?? {}).flatMap(name => [name, `${name}/*`]), 'gsap'],
  // Bundled CommonJS dependencies may call require() for Node built-ins
  banner: {
    js: "import { createRequire as __eligianCreateRequire } from 'node:module';\nconst require = __eligianCreateRequire(import.meta.url);",
  },
  sourcemap: !minify,
  minify,
  // Readable error messages and stack traces from the minified build
  keepNames: minify,
  plugins,
});

// The eval assertion library and the gate's step logic (spec 058 FR-083), for the
// harness under evals/mcp/: built with the CLI in every mode, never packed (`files`
// does not list dist/evals). main.ts never imports src/mcp/evals/.
const evalsCtx = await esbuild.context({
  entryPoints: ['src/mcp/evals/index.ts'],
  outfile: 'dist/evals/assert.mjs',
  bundle: true,
  target: 'ES2022',
  format: 'esm',
  loader: { '.ts': 'ts' },
  platform: 'node',
  define: {
    __ELIGIAN_VERSION__: JSON.stringify(pkg.version),
    __ELIGIUS_VERSION__: JSON.stringify(eligiusVersion),
  },
  external: Object.keys(pkg.dependencies ?? {}).flatMap(name => [name, `${name}/*`]),
  banner: {
    js: "import { createRequire as __eligianCreateRequire } from 'node:module';\nconst require = __eligianCreateRequire(import.meta.url);",
  },
  sourcemap: !minify,
  minify,
  keepNames: minify,
  plugins,
});

// What the pages of `eligian dev` load: the recorder of Eligius DevTools (spec 062 phase 5)
const pageAgentCtx = await esbuild.context({
  entryPoints: ['src/dev/page-agent.ts'],
  outfile: 'dist/page-agent.js',
  bundle: true,
  target: 'ES2022',
  format: 'iife',
  platform: 'browser',
  minify,
  plugins,
});

// The speaker view (spec 067): its page, and what answers it in the page of the presentation
// ... and what connects a page of `eligian present` to its relay
const speakerCtx = await esbuild.context({
  entryPoints: {
    'speaker-page': 'src/speaker/page/speaker-page.ts',
    'speaker-stage': 'src/speaker/page/stage-agent.ts',
    'present-page': 'src/present/page/relay-client.ts',
  },
  outdir: 'dist',
  bundle: true,
  target: 'ES2022',
  format: 'iife',
  platform: 'browser',
  minify: true,
  plugins,
});

// The two pages of `eligian render` (spec 063): the clock of the presentation, and the encoder.
// Mediabunny (MPL-2.0) is compiled into the second; its licence comment stays, minified too
const renderCtx = await esbuild.context({
  entryPoints: { 'render-page': 'src/render/page/render-page.ts', 'render-encoder': 'src/render/page/encoder.ts' },
  outdir: 'dist',
  bundle: true,
  target: 'ES2022',
  format: 'iife',
  platform: 'browser',
  legalComments: 'inline',
  minify,
  plugins,
});

const contexts = [cliCtx, evalsCtx, pageAgentCtx, speakerCtx, renderCtx];
if (watch) {
  await Promise.all(contexts.map(context => context.watch()));
} else {
  await Promise.all(contexts.map(context => context.rebuild()));
  await Promise.all(contexts.map(context => context.dispose()));
}
