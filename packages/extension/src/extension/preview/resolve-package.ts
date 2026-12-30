/**
 * The file of an npm package that an import in the browser gets, by the rules of esbuild: Node's own
 * `require.resolve` does not know a package that is only there for `import`.
 */
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { moduleFileCandidates } from '@eligian/shared-utils';

type Kind = 'import' | 'require';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readManifest(directory: string): Record<string, unknown> | undefined {
  try {
    const manifest: unknown = JSON.parse(
      fs.readFileSync(path.join(directory, 'package.json'), 'utf-8')
    );
    return isRecord(manifest) ? manifest : undefined;
  } catch {
    return undefined;
  }
}

/** The path that a target of `exports` gives under the conditions of a browser bundle. */
function targetOf(target: unknown, conditions: ReadonlySet<string>): string | undefined {
  if (typeof target === 'string') return target;
  if (Array.isArray(target)) {
    return target.map(one => targetOf(one, conditions)).find(found => found !== undefined);
  }
  if (!isRecord(target)) return undefined;
  for (const [condition, nested] of Object.entries(target)) {
    if (condition !== 'default' && !conditions.has(condition)) continue;
    const found = targetOf(nested, conditions);
    if (found !== undefined || nested === null) return found;
  }
  return undefined;
}

/** What `exports` has for a subpath, `.` or `./lib/x`. */
function exportOf(
  exports: unknown,
  subpath: string,
  conditions: ReadonlySet<string>
): string | undefined {
  const hasSubpaths = isRecord(exports) && Object.keys(exports).some(key => key.startsWith('.'));
  if (!hasSubpaths) return subpath === '.' ? targetOf(exports, conditions) : undefined;
  if (subpath in exports) return targetOf(exports[subpath], conditions);
  // `./lib/*`: the longest one that fits
  const [pattern] = Object.keys(exports)
    .filter(key => {
      const [before, after] = key.split('*');
      return (
        after !== undefined &&
        subpath.length >= key.length &&
        subpath.startsWith(before!) &&
        subpath.endsWith(after)
      );
    })
    .sort((a, b) => b.indexOf('*') - a.indexOf('*'));
  if (pattern === undefined) return undefined;
  const [before, after] = pattern.split('*');
  const star = subpath.slice(before!.length, subpath.length - after!.length);
  return targetOf(exports[pattern], conditions)?.split('*').join(star);
}

const isFile = (file: string): boolean =>
  fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

export function resolvePackage(specifier: string, from: string, kind: Kind): string | undefined {
  const [, name, rest] = /^((?:@[^/]+\/)?[^/]+)(.*)$/.exec(specifier) ?? [];
  if (name === undefined) return undefined;
  const conditions = new Set([kind, 'module', 'browser']);
  for (let directory = from; ; directory = path.dirname(directory)) {
    const home = path.join(directory, 'node_modules', name);
    const manifest = readManifest(home);
    if (manifest?.exports != null) {
      const target = exportOf(manifest.exports, `.${rest}`, conditions);
      const file = target === undefined ? undefined : path.join(home, target);
      return file !== undefined && isFile(file) ? fs.realpathSync(file) : undefined;
    }
    if (fs.existsSync(home)) {
      const { browser, module, main } = manifest ?? {};
      const entries = rest ? [`.${rest}`] : [browser, module, main, 'index'];
      const file = entries
        .filter((entry): entry is string => typeof entry === 'string')
        .flatMap(entry => moduleFileCandidates(path.join(home, entry)))
        .find(isFile);
      if (file !== undefined) return fs.realpathSync(file);
    }
    if (path.dirname(directory) === directory) break;
  }
  try {
    return createRequire(path.join(from, 'index.js')).resolve(specifier);
  } catch {
    return undefined;
  }
}
