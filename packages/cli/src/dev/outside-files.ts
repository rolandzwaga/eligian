/**
 * The files outside the program's directory that a program uses: a shared
 * library (`../controls/controls.eligian`) and what that brings along (its
 * layout, stylesheets, host module, images). `eligian dev` watches its own
 * directory whole, and of the rest only these.
 *
 * Found by following every relative path in the text of the files, starting at
 * the entry. Reading the text instead of asking the compiler also works while
 * the program does not compile, which is when a change has to be seen.
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

/** Files that can name other files. */
const READ = /\.(eligian|css|html?|[cm]?[jt]sx?)$/i;
/** `"./x"`, `'../x'`, `url(../x)` */
const RELATIVE_PATH = /["'(]\s*(\.\.?\/[^"'()\s?#]+)/g;
/** What a module path without an extension can stand for. */
const MODULE_ENDINGS = ['.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.js'];

const isFile = async (file: string): Promise<boolean> =>
  fs.stat(file).then(
    stats => stats.isFile(),
    () => false
  );

/** The existing file (or files: `./x.js` may be written as `x.ts`) a path stands for. */
async function filesOf(target: string): Promise<string[]> {
  if (await isFile(target)) return [target];
  const candidates = [
    ...MODULE_ENDINGS.map(ending => path.normalize(target + ending)),
    target.replace(/\.js$/, '.ts'),
  ];
  for (const candidate of candidates) {
    if (await isFile(candidate)) return [candidate];
  }
  // Not there (yet): watched, so the program is built again when it appears
  return path.extname(target) === '' ? [] : [target];
}

/** Whether `file` lies in `directory`, at any depth. */
export function isInside(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** The absolute paths of the files outside the directory of `entry` that it uses. */
export async function outsideFiles(entry: string): Promise<Set<string>> {
  const root = path.dirname(entry);
  const seen = new Set([entry]);
  const work = [entry];
  while (work.length > 0) {
    const file = work.pop() as string;
    if (!READ.test(file)) continue;
    const text = await fs.readFile(file, 'utf-8').catch(() => '');
    for (const [, relative] of text.matchAll(RELATIVE_PATH)) {
      for (const target of await filesOf(path.resolve(path.dirname(file), relative))) {
        if (seen.has(target) || /[\\/]node_modules[\\/]/.test(target)) continue;
        seen.add(target);
        work.push(target);
      }
    }
  }
  return new Set([...seen].filter(file => !isInside(root, file)));
}
