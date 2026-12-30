/**
 * The files that a module path can stand for, the most likely first, as esbuild has it: `./panel`
 * without its extension or as a directory, and `./panel.js` written as `panel.ts`.
 */
const ENDINGS = ['.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs', '.css', '.json'];
const INDEX_ENDINGS = ENDINGS.slice(0, 4);
const WRITTEN_AS: Readonly<Record<string, readonly string[]>> = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx', '.ts'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

export function moduleFileCandidates(target: string): string[] {
  const [extension = ''] = /\.[cm]?jsx?$/.exec(target) ?? [];
  const bare = target.slice(0, target.length - extension.length);
  return [
    target,
    ...(WRITTEN_AS[extension] ?? []).map(ending => bare + ending),
    ...ENDINGS.map(ending => target + ending),
    ...INDEX_ENDINGS.map(ending => `${target}/index${ending}`),
  ];
}
