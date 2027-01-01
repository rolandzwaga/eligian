/**
 * Worker thread that bundles a host module for the preview (audit idea #24).
 *
 * esbuild-wasm's Node API starts its service by spawning `node`, which a VS
 * Code user may not have; its browser build runs the WebAssembly in this
 * process instead. That build expects a browser global (`self`) and has no
 * file system, so it runs here, in a worker of its own (the globals stay out
 * of the shared extension host), with a plugin that resolves and reads files:
 * relative paths as TypeScript writes them, and npm packages (`resolve-package.ts`),
 * both by the rules of esbuild, which the CLI bundles with.
 *
 * With `gsapFrom` (a directory) the bundle also exports the GSAP installed there
 * as `__eligianGsap`: one copy for the host module's plugins and for Eligius.
 *
 * Messages: `{ id, entry?, gsapFrom? }` in, `{ id, code }` or `{ id, errors }` out.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { moduleFileCandidates } from '@eligian/shared-utils';
import { resolvePackage } from './resolve-package.js';

(globalThis as Record<string, unknown>).self = globalThis;

type Esbuild = typeof import('esbuild-wasm');

const LOADERS: Record<string, 'ts' | 'tsx' | 'js' | 'jsx' | 'json' | 'css'> = {
  ts: 'ts',
  mts: 'ts',
  cts: 'ts',
  tsx: 'tsx',
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  jsx: 'jsx',
  json: 'json',
  css: 'css',
};
/** A namespace of our own: the browser build only accepts POSIX paths in 'file'. */
const NAMESPACE = 'eligian-host';

/**
 * What a project may leave out, because the CLI has it: `--bundle` then takes the CLI's. Here it is
 * the preview's own (`media/preview.ts`), so the module shares them with the engine.
 */
const ENGINE_PACKAGES: ReadonlyMap<string, string> = new Map([
  ['eligius', 'module.exports = globalThis.__eligianPackages.eligius;'],
  ['eligius/runtime', 'module.exports = globalThis.__eligianPackages.eligius;'],
  [
    'jquery',
    'const { jquery } = globalThis.__eligianPackages;\nexport { jquery as $, jquery as jQuery, jquery as default };',
  ],
]);
const ENGINE_NAMESPACE = 'eligian-engine';

let ready: Promise<Esbuild> | undefined;

function esbuild(): Promise<Esbuild> {
  ready ??= (async () => {
    const api = (await import('esbuild-wasm/lib/browser.js')) as unknown as Esbuild & {
      default?: Esbuild;
    };
    const module = api.default ?? api;
    const wasmModule = await WebAssembly.compile(fs.readFileSync(workerData.wasmPath as string));
    await module.initialize({ wasmModule, worker: false });
    return module;
  })();
  return ready;
}

const isFile = (file: string): boolean =>
  fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

const resolveFile = (base: string): string | undefined => moduleFileCandidates(base).find(isFile);

/** The path of the `gsap` that a file in `directory` would import, or undefined. */
const installedGsap = (directory: string): string | undefined =>
  resolvePackage('gsap', directory, 'import');

/** The path of the entry that joins the host module and GSAP: no file has it. */
const JOINED_ENTRY = 'eligian-host-entry';

interface BundleRequest {
  readonly entry?: string;
  readonly gsapFrom?: string;
}

async function bundle({
  entry,
  gsapFrom,
}: BundleRequest): Promise<{ code: string } | { errors: string[] }> {
  const gsap = gsapFrom === undefined ? undefined : installedGsap(gsapFrom);
  if (entry === undefined && gsap === undefined) return { code: 'export {};\n' };
  const joined = [
    ...(entry === undefined ? [] : [`export * from ${JSON.stringify(entry)};`]),
    ...(gsap === undefined
      ? []
      : [`export { gsap as __eligianGsap } from ${JSON.stringify(gsap)};`]),
  ].join('\n');
  const api = await esbuild();
  try {
    const result = await api.build({
      entryPoints: [gsap === undefined ? (entry as string) : JOINED_ENTRY],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      write: false,
      logLevel: 'silent',
      plugins: [
        {
          name: 'eligian-host-fs',
          setup(build) {
            build.onResolve({ filter: /.*/ }, args => {
              if (args.path === JOINED_ENTRY && args.kind === 'entry-point') {
                return { path: JOINED_ENTRY, namespace: NAMESPACE };
              }
              // From the importer's own path (as returned below): the browser build
              // reports resolveDir POSIX-style ('/C:\\…') on Windows
              const from = path.dirname(args.importer || entry || '');
              if (args.path.startsWith('.') || path.isAbsolute(args.path)) {
                const file = resolveFile(path.resolve(from, args.path));
                return file
                  ? { path: file, namespace: NAMESPACE }
                  : { errors: [{ text: `Cannot find '${args.path}' (from ${from})` }] };
              }
              const file = resolvePackage(
                args.path,
                from,
                args.kind === 'require-call' ? 'require' : 'import'
              );
              if (!file && ENGINE_PACKAGES.has(args.path)) {
                return { path: args.path, namespace: ENGINE_NAMESPACE };
              }
              return file
                ? { path: file, namespace: NAMESPACE }
                : { errors: [{ text: `Cannot find package '${args.path}' (from ${from})` }] };
            });
            build.onLoad({ filter: /.*/, namespace: ENGINE_NAMESPACE }, args => ({
              contents: ENGINE_PACKAGES.get(args.path),
              loader: 'js',
            }));
            build.onLoad({ filter: /.*/, namespace: NAMESPACE }, args =>
              args.path === JOINED_ENTRY
                ? { contents: joined, loader: 'js' }
                : {
                    contents: fs.readFileSync(args.path),
                    loader: LOADERS[path.extname(args.path).slice(1).toLowerCase()] ?? 'js',
                    resolveDir: path.dirname(args.path),
                  }
            );
          },
        },
      ],
    });
    return { code: result.outputFiles?.[0]?.text ?? '' };
  } catch (error) {
    const failure = error as {
      errors?: { text: string; location?: { file: string; line: number } }[];
    };
    return {
      errors: failure.errors?.map(e =>
        e.location
          ? `${e.location.file.replace(`${NAMESPACE}:`, '')}:${e.location.line}: ${e.text}`
          : e.text
      ) ?? [String(error)],
    };
  }
}

parentPort?.on('message', (message: { id: number } & BundleRequest) => {
  void bundle(message).then(result => parentPort?.postMessage({ id: message.id, ...result }));
});
