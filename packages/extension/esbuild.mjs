//@ts-check
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

// --production: the Marketplace build (vscode:prepublish): minified, no source
// maps, names kept (readable error messages and stack traces), and out/ rebuilt
// from scratch so nothing stale is packaged. --minify: minified only.
const production = process.argv.includes('--production');
if (production) rmSync('out', { recursive: true, force: true });

// Idea #24: the WebAssembly esbuild the host-bundler worker loads at runtime
mkdirSync('out', { recursive: true });
copyFileSync(createRequire(import.meta.url).resolve('esbuild-wasm/esbuild.wasm'), 'out/esbuild.wasm');

const watch = process.argv.includes('--watch');
const minify = production || process.argv.includes('--minify');

const success = watch ? 'Watch build succeeded' : 'Build succeeded';

function getTime() {
  const date = new Date();
  return `[${`${padZeroes(date.getHours())}:${padZeroes(date.getMinutes())}:${padZeroes(date.getSeconds())}`}] `;
}

function padZeroes(i) {
  return i.toString().padStart(2, '0');
}

/**
 * The workspace packages from their TypeScript sources, as in the CLI. Their built files are bundles
 * with a Langium of their own; with that and the one the server imports there were two, and the one
 * did not know the other's OperationCancelled: a cancelled request became an error message.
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

/** @type {esbuild.Plugin} */
const workspaceSources = {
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

const plugins = [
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

// Build extension and language server (Node.js)
const ctx = await esbuild.context({
  // Entry points for the vscode extension and the language server
  // Idea #24: the worker that bundles host modules for the preview (esbuild-wasm)
  entryPoints: [
    'src/extension/main.ts',
    'src/language/main.ts',
    'src/extension/preview/host-bundler-worker.ts',
  ],
  outdir: 'out',
  bundle: true,
  target: 'ES2017',
  // VSCode's extension host is still using cjs, so we need to transform the code
  format: 'cjs',
  // To prevent confusing node, we explicitly use the `.cjs` extension
  outExtension: {
    '.js': '.cjs',
  },
  loader: { '.ts': 'ts' },
  external: ['vscode'],
  platform: 'node',
  sourcemap: !minify,
  minify,
  keepNames: minify,
  plugins: [workspaceSources, ...plugins],
});

// Build webview script (Browser)
const webviewCtx = await esbuild.context({
  entryPoints: ['media/preview.ts'],
  outdir: 'out/media',
  bundle: true,
  target: 'es2020',
  format: 'iife',
  platform: 'browser',
  sourcemap: !minify,
  minify,
  keepNames: minify,
  // Provide empty stubs for Node.js modules (not used in browser context)
  alias: {
    'node:fs': './media/empty-stub.ts',
    'node:path': './media/empty-stub.ts',
    // GSAP comes from the presentation's project, never from the extension (its licence)
    gsap: './media/gsap-shim.cjs',
  },
  plugins,
});

// Build locale editor webview script (Browser)
const localeEditorCtx = await esbuild.context({
  entryPoints: ['media/locale-editor.ts'],
  outdir: 'out/media',
  bundle: true,
  target: 'es2020',
  format: 'iife',
  platform: 'browser',
  sourcemap: !minify,
  minify,
  keepNames: minify,
  plugins: [workspaceSources, ...plugins],
});

// Build the timeline view webview script (Browser, idea #20)
const timelineViewCtx = await esbuild.context({
  entryPoints: ['media/timeline-view.ts'],
  outdir: 'out/media',
  bundle: true,
  target: 'es2020',
  format: 'iife',
  platform: 'browser',
  sourcemap: !minify,
  minify,
  keepNames: minify,
  plugins,
});

if (watch) {
  await ctx.watch();
  await webviewCtx.watch();
  await localeEditorCtx.watch();
  await timelineViewCtx.watch();
} else {
  await ctx.rebuild();
  await webviewCtx.rebuild();
  await localeEditorCtx.rebuild();
  await timelineViewCtx.rebuild();
  ctx.dispose();
  webviewCtx.dispose();
  localeEditorCtx.dispose();
  timelineViewCtx.dispose();
}
