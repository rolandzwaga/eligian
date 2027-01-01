/** What nothing uses (spec 069) in `eligian check` and `eligian_check` */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ANALYSIS_CODES } from '@eligian/language';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CheckOptions, parseKinds, runCheck } from '../check/check-command.js';
import { sourceOf } from '../mcp/diagnostics.js';

describe('eligian check, and what nothing uses', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-check-unused-'));
    fs.writeFileSync(
      path.join(dir, 'l.eligian'),
      'library l\naction one() [ selectElement("p") ]\naction two() [ selectElement("p") ]\n'
    );
    fs.writeFileSync(path.join(dir, 's.css'), 'p { colr: red }\n.old { color: red }\n');
    fs.writeFileSync(
      path.join(dir, 'p.eligian'),
      `languages {
  * "en-US" "English"
}
styles "./s.css"
import { one } from "./l.eligian"
locales "./locales.json"
const left = 1
timeline "t" in "body" using raf {
  at 0s..1s one()
}
`
    );
    fs.writeFileSync(
      path.join(dir, 'locales.json'),
      '{\n  "en-US": {\n    "menu": "Menu"\n  }\n}\n'
    );
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const check = async (patterns: string[], options: Partial<CheckOptions> = {}) => {
    const { output, exitCode } = await runCheck(patterns, {
      cwd: dir,
      format: 'json',
      version: '0',
      warningsAsErrors: false,
      ...options,
    });
    const { files } = JSON.parse(output) as {
      files: { file: string; diagnostics: { code: string }[] }[];
    };
    return {
      exitCode,
      found: files.flatMap(({ file, diagnostics }) => diagnostics.map(({ code }) => [file, code])),
    };
  };

  const OWN = [
    ['locales.json', 'unused-locale-key'],
    ['p.eligian', 'unused-constant'],
  ];
  const byFile = (found: string[][]) => [...found].sort((a, b) => a.join().localeCompare(b.join()));

  it('is in the report, and fails it with --max-warnings 0', async () => {
    const { found } = await check(['.']);
    expect(byFile(found)).toEqual([
      ['l.eligian', 'unused-action'],
      OWN[0],
      OWN[1],
      ['s.css', 'css-unknown-property'],
      ['s.css', 'css-unused-class'],
    ]);
    expect((await check(['.'], { maxWarnings: 0 })).exitCode).toBe(1);
  });

  it('is all there is with --only unused, and a file without findings of that kind is left out', async () => {
    expect(byFile((await check(['.'], { only: ['unused'] })).found)).toEqual([
      ['l.eligian', 'unused-action'],
      ...OWN,
      ['s.css', 'css-unused-class'],
    ]);
    expect((await check(['.'], { only: ['unused'], unused: false })).found).toEqual([
      ['s.css', 'css-unused-class'],
    ]);
  });

  it('says nothing about a library when files are named one by one: others may use it', async () => {
    const { found } = await check(['p.eligian', 'l.eligian'], { css: false });
    expect(byFile(found)).toEqual(OWN);
  });

  it('knows the kinds of --only', () => {
    expect(parseKinds('unused')).toEqual(['unused']);
    expect(parseKinds('unused,nothing')).toBeNull();
  });

  it('has a source of its own for agents', () => {
    for (const code of ANALYSIS_CODES) expect(sourceOf(code), code).toBe('analysis');
  });
});
