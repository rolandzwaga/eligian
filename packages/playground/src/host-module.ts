/**
 * The host module of a program (`extensions "./host.ts"`) for the frame: a small converter takes the
 * types out and makes `require` of the imports, and the files are joined to one function. The CLI
 * and VS Code bundle with esbuild, which is 80 times as large; what this one cannot do is take a
 * package from npm. As there, nothing checks the types.
 */
import { posix } from 'node:path';
import {
  type HostModule,
  hostModuleOf,
  type Program,
  withLoadedDocuments,
} from '@eligian/language';
import { moduleFileCandidates } from '@eligian/shared-utils';
import { transform } from 'sucrase';
import { parse } from 'sucrase/dist/esm/parser/index.js';
import type { HostPayload } from '../../extension/media/host-registrations.js';
import { bytesOf, isFile } from './node/files.js';
import { HOST_PACKAGES } from './packages.js';
import type { HostProblem } from './protocol.js';

const textOf = (path: string) => bytesOf(path).toString('utf8');

/** The imports in what the converter writes; comments and texts can have the same words in them */
const requiredBy = (code: string): readonly string[] => {
  const words = parse(code, false, false, false).tokens.map(({ start, end }) =>
    code.slice(start, end)
  );
  return words.flatMap((word, i) => {
    const name = /^(['"])(.+)\1$/.exec(words[i + 2] ?? '')?.[2];
    const isCall = word === 'require' && words[i - 1] !== '.' && words[i + 1] === '(';
    return isCall && name !== undefined && words[i + 3] === ')' ? [name] : [];
  });
};

class Unusable extends Error {
  constructor(readonly problem: HostProblem) {
    super(problem.message);
  }
}

function convert(path: string): string {
  const text = textOf(path);
  if (path.endsWith('.json')) return `module.exports = ${text}`;
  try {
    return transform(text, { transforms: ['typescript', 'imports'], disableESTransforms: true })
      .code;
  } catch (error) {
    const { message, loc } = error as { message: string; loc?: { line: number; column: number } };
    throw new Unusable({
      message: message.replace(/^Error transforming [^:]*: /, '').replace(/ \(\d+:\d+\)$/, ''),
      path,
      position: loc && { line: loc.line - 1, character: loc.column - 1 },
    });
  }
}

/** The line of an import, for its message */
function placeOf(name: string, path: string) {
  const line = textOf(path)
    .split('\n')
    .findIndex(each => /\b(import|from|export)\b/.test(each) && each.includes(name));
  return line < 0 ? undefined : { line, character: 0 };
}

/** The code of a function body that returns what the module at `entry` exports */
function join(entry: string): string {
  const joined = new Map<string, string>();
  const add = (path: string): void => {
    if (joined.has(path)) return;
    // Before its imports, for two files that import each other
    joined.set(path, '');
    const code = convert(path);
    const targets = requiredBy(code).map(name => {
      if (!name.startsWith('.')) {
        if (HOST_PACKAGES.includes(name)) return [name, name];
        const message = `The playground does not have the package "${name}": download the program to use it`;
        throw new Unusable({ message, path, position: placeOf(name, path) });
      }
      const target = moduleFileCandidates(posix.resolve(posix.dirname(path), name)).find(isFile);
      if (target) return [name, target];
      throw new Unusable({
        message: `There is no file "${name}"`,
        path,
        position: placeOf(name, path),
      });
    });
    joined.set(
      path,
      `[${JSON.stringify(Object.fromEntries(targets))}, (require, module, exports) => {${code}\n}]`
    );
    for (const [name, target] of targets) if (name !== target) add(target);
  };
  add(entry);
  const files = [...joined].map(([path, code]) => `${JSON.stringify(path)}: ${code}`);
  return `const files = {${files.join(',\n')}};
const loaded = {};
const load = path => {
  if (loaded[path]) return loaded[path].exports;
  const module = (loaded[path] = { exports: {} });
  const [targets, run] = files[path];
  run(name => files[targets[name]] ? load(targets[name]) : packages[name], module, module.exports);
  return module.exports;
};
return load(${JSON.stringify(entry)});`;
}

async function declared(program: string): Promise<HostModule | undefined> {
  // Most programs have none, and this reads the program once more
  if (!/^\s*extensions\s/m.test(textOf(program))) return undefined;
  return withLoadedDocuments([program], ({ documentOf }) => {
    const root = documentOf(program)?.parseResult.value;
    return root && hostModuleOf(root as Program);
  });
}

/** What the frame registers: `url` has the code, for `hostRegistrations` of the preview */
export async function hostFor(
  program: string
): Promise<{ readonly host?: HostPayload; readonly hostProblem?: HostProblem }> {
  const host = await declared(program);
  if (!host) return {};
  const entry = moduleFileCandidates(posix.resolve(posix.dirname(program), host.path)).find(isFile);
  // The language server reports a file that is not there
  if (!entry) return { hostProblem: { message: `There is no file "${host.path}"`, path: program } };
  try {
    return { host: { ...host, url: join(entry) } };
  } catch (error) {
    if (error instanceof Unusable) return { hostProblem: error.problem };
    throw error;
  }
}
