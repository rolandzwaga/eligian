/**
 * How esbuild reads the host module of a program, the same for a bundle and for `eligian smoke`:
 * what the one accepts, the other does too.
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BuildOptions } from 'esbuild';

/** Directory of this module: inside the installed CLI package (dist/ or src/bundler/). */
const CLI_DIR = path.dirname(fileURLToPath(import.meta.url));

const isDirectory = (directory: string): Promise<boolean> =>
  fs.stat(directory).then(
    stat => stat.isDirectory(),
    () => false
  );

/** The `node_modules` directories at and above `directory`, the nearest first. */
async function nodeModulesAbove(directory: string): Promise<string[]> {
  const above: string[] = [];
  for (let at = path.resolve(directory); at !== path.dirname(at); at = path.dirname(at)) {
    above.push(path.join(at, 'node_modules'));
  }
  const exist = await Promise.all(above.map(isDirectory));
  return above.filter((_, index) => exist[index]);
}

/**
 * Where a package is looked for that the importing file does not find itself: the project's own
 * directories first (its versions win), then the CLI's, which has `eligius` and `jquery` as
 * dependencies, so a project without them still works.
 */
export async function hostNodePaths(projectDir: string): Promise<string[]> {
  const found = await Promise.all([projectDir, CLI_DIR].map(nodeModulesAbove));
  return [...new Set(found.flat())];
}

export const HOST_BUILD_OPTIONS = {
  bundle: true,
  // ESM for modern browsers, loaded through <script type="module">
  format: 'esm',
  platform: 'browser',
  target: 'ES2020',
  define: { 'process.env.NODE_ENV': '"production"' },
  // Eligius has them in utility functions that a browser does not call
  external: ['node:fs', 'node:path'],
  // Errors are thrown and warnings returned; esbuild's own output would report each of them twice
  logLevel: 'silent',
} as const satisfies BuildOptions;
