//@ts-check
import * as esbuild from 'esbuild';
import { reportBuilds } from '../../scripts/report-builds.mjs';

const watch = process.argv.includes('--watch');
const minify = process.argv.includes('--minify');

const success = watch ? 'Watch build succeeded' : 'Build succeeded';

const plugins = [reportBuilds(success)];

// Build language package as CommonJS bundle (for VS Code extension - REQUIRED)
const ctxCjs = await esbuild.context({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.cjs',
  bundle: true,
  target: 'ES2020',
  format: 'cjs',
  loader: { '.ts': 'ts', '.json': 'json' },
  // Bundle everything except vscode and problematic ESM packages
  external: ['vscode'],
  platform: 'node',
  sourcemap: !minify,
  minify,
  plugins,
});

// Build errors module as separate CommonJS bundle (Feature 018 - US1)
const ctxErrors = await esbuild.context({
  entryPoints: ['src/errors/index.ts'],
  outfile: 'dist/errors/index.cjs',
  bundle: true,
  target: 'ES2017',
  format: 'cjs',
  loader: { '.ts': 'ts', '.json': 'json' },
  external: ['vscode', '@eligian/shared-utils'],
  platform: 'node',
  sourcemap: !minify,
  minify,
  plugins,
});

// The checks of one program as a separate bundle: they bring the resolver of eligius/lint (about
// 150 KB) and css-tree (about 200 KB), which only `eligian check` and the language server use. The
// main bundle is CommonJS, so its consumers (the extension host among them) could not tree-shake it.
const ctxProgramChecks = await esbuild.context({
  entryPoints: ['src/analysis/program-checks.ts'],
  outfile: 'dist/program-checks/index.cjs',
  bundle: true,
  // css-tree has lookbehinds and Object.hasOwn of its own; the solver of conditions uses bigint
  target: 'ES2020',
  format: 'cjs',
  loader: { '.ts': 'ts', '.json': 'json' },
  external: ['vscode'],
  platform: 'node',
  sourcemap: !minify,
  minify,
  plugins,
});

// Reads the types of host modules with the TypeScript compiler: Node only, so not in the main
// bundle, which the playground uses too.
const ctxHostTypes = await esbuild.context({
  entryPoints: ['src/typing/read-host-types.ts'],
  outfile: 'dist/host-types/index.cjs',
  bundle: true,
  target: 'ES2020',
  format: 'cjs',
  platform: 'node',
  sourcemap: !minify,
  minify,
  plugins,
});

// The entry of the Eligian MCP server (spec 058): the language-server data and
// helpers it reads beyond the package root.
const ctxMcp = await esbuild.context({
  entryPoints: ['src/mcp.ts'],
  outfile: 'dist/mcp/index.cjs',
  bundle: true,
  target: 'ES2020',
  format: 'cjs',
  loader: { '.ts': 'ts', '.json': 'json' },
  external: ['vscode'],
  platform: 'node',
  sourcemap: !minify,
  minify,
  plugins,
});

const contexts = [ctxCjs, ctxErrors, ctxProgramChecks, ctxHostTypes, ctxMcp];
if (watch) {
  await Promise.all(contexts.map(ctx => ctx.watch()));
} else {
  await Promise.all(contexts.map(ctx => ctx.rebuild()));
  for (const ctx of contexts) ctx.dispose();
}
