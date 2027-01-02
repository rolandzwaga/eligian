/** What `eligian check` knows (spec 072): every program of `mistakes.ts`, in one check. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { type CheckFileResult, findingKind } from '@eligian/language';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkPaths } from '../check/check-command.js';
import { FILES, HEADER, MISTAKES } from './mistakes.js';

/** What else is true of these small programs: they do not undo what they do */
const BESIDE_THE_POINT: ReadonlySet<string> = new Set([
  'state-not-restored',
  'class-never-removed',
  'controller-imbalance',
]);

/** Information, which only the rows of phase 11 are about */
const isHint = (code: string) => findingKind(code) === 'hints' || code === 'class-removed-early';

let dir: string;
let results: ReadonlyMap<string, readonly string[]>;

const HINTED: ReadonlySet<string> = new Set(
  MISTAKES.filter(({ phase }) => phase === 11).flatMap(({ name }) => [
    `${name}.eligian`,
    `${name}.right.eligian`,
  ])
);

const codesOf = ({ file, diagnostics }: CheckFileResult) =>
  diagnostics
    .filter(
      ({ code, severity }) =>
        (severity !== 'info' || (isHint(code) && HINTED.has(path.basename(file)))) &&
        !BESIDE_THE_POINT.has(code)
    )
    .map(({ code }) => code);

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-mistakes-'));
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(dir, name), text);
  const files = MISTAKES.flatMap(({ name, wrong, right }) =>
    Object.entries({ [name]: wrong, ...(right ? { [`${name}.right`]: right } : {}) })
  ).map(([name, text]) => {
    const file = path.join(dir, `${name}.eligian`);
    fs.writeFileSync(file, text.startsWith('languages') ? text : HEADER + text);
    return file;
  });
  const checked = await checkPaths(files, {
    lint: true,
    review: true,
    analysis: { scope: 'project', kinds: ['hints'] },
  });
  results = new Map(checked.map(result => [path.basename(result.file), codesOf(result)]));
}, 120_000);

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('a mistake', () => {
  it.each(MISTAKES.filter(({ code }) => code))('$name: $code', ({ name, code, right, file }) => {
    expect(results.get(file ?? `${name}.eligian`)).toContain(code);
    expect(right, 'the same program without the mistake').toBeDefined();
    expect(results.get(`${name}.right.eligian`)).toEqual([]);
  });

  // Found now? Then the table gets its code
  it.each(MISTAKES.filter(({ code }) => !code))('$name: not found yet', ({ name }) => {
    expect(results.get(`${name}.eligian`)).toEqual([]);
  });
});
