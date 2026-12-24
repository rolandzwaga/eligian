/**
 * Spec 060, phase 5 (FR-008 / SC-006 programs and JSON, plan C-14): the complete programs in the
 * canvas sections of LANGUAGE_SPEC.md check clean next to the files they name, the §8.1.2 example
 * is a short version of `examples/canvas-globe/main.eligian`, and its JSON block is the compiler's
 * output.
 *
 * `checkFiles` shares one Langium workspace, so the cases run one after another.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, describe, expect, it } from 'vitest';
import { normaliseIds } from '../compiler/__tests__/config-baseline.js';
import { checkFiles } from '../compiler/pipeline/check.js';
import { compileWithMap } from '../compiler/pipeline.js';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SPEC = fs
  .readFileSync(path.join(REPO_ROOT, 'LANGUAGE_SPEC.md'), 'utf8')
  .replace(/\r\n?/g, '\n');
const CANVAS_GLOBE = path.join(REPO_ROOT, 'examples', 'canvas-globe');
const FIXTURES = path.join(__dirname, '__fixtures__', 'language-spec-canvas');

/** From the heading line that starts with `headingPrefix` to the next heading of the same or a higher level. */
function sectionOf(spec: string, headingPrefix: string): string {
  const lines = spec.split('\n');
  const start = lines.findIndex(line => line.startsWith(headingPrefix));
  if (start < 0) throw new Error(`LANGUAGE_SPEC.md has no heading "${headingPrefix}"`);
  const level = /^#+/.exec(headingPrefix)![0].length;
  const nextHeading = new RegExp(`^#{1,${level}} `);
  let end = start + 1;
  while (end < lines.length && !nextHeading.test(lines[end])) end++;
  return lines.slice(start, end).join('\n');
}

/** The fenced blocks of `language` in `section` whose preceding non-blank line is not `**Syntax**:`. */
function fencedBlocks(section: string, language: string): { block: string; line: number }[] {
  const lines = section.split('\n');
  const blocks: { block: string; line: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== `\`\`\`${language}`) continue;
    let previous = i - 1;
    while (previous >= 0 && lines[previous].trim() === '') previous--;
    let end = i + 1;
    while (end < lines.length && lines[end].trim() !== '```') end++;
    if (previous < 0 || lines[previous].trim() !== '**Syntax**:') {
      blocks.push({ block: lines.slice(i + 1, end).join('\n'), line: i });
    }
    i = end;
  }
  return blocks;
}

function eligianBlocks(section: string): string[] {
  return fencedBlocks(section, 'eligian').map(b => b.block);
}

const isProgram = (block: string): boolean => /^timeline\s+"/m.test(block);

const SECTIONS = ['#### 3.2.2', '#### 3.2.5', '#### 3.2.6', '### 8.1.2', '### 8.1.3'];

// Computed at collection time (it.each needs the list): a missing section throws, a red run
const programs = SECTIONS.flatMap(heading =>
  eligianBlocks(sectionOf(SPEC, heading))
    .filter(isProgram)
    .map(block => [heading, block] as const)
);
const SECTION_812 = sectionOf(SPEC, '### 8.1.2');
const PROGRAM_812 = eligianBlocks(SECTION_812).find(isProgram);

/** The `"./<file>"` literals of the import, layout, styles and extensions lines. */
function namedFiles(program: string): string[] {
  const pattern = /^\s*(?:import\b.*\bfrom|layout|styles|extensions)\s+"\.\/([^"]+)"/gm;
  return [...program.matchAll(pattern)].map(m => m[1]);
}

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Writes `program` to `<temp>/main.eligian` with the files it names; returns the file's path. */
function writeProgram(program: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lang-spec-'));
  tempDirs.push(dir);
  for (const name of namedFiles(program)) {
    const source = [path.join(CANVAS_GLOBE, name), path.join(FIXTURES, name)].find(candidate =>
      fs.existsSync(candidate)
    );
    expect(source, `no file "./${name}" in examples/canvas-globe or __fixtures__`).toBeDefined();
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source!, target);
  }
  const file = path.join(dir, 'main.eligian');
  fs.writeFileSync(file, program);
  return file;
}

async function checkProgram(program: string) {
  const [result] = await Effect.runPromise(checkFiles([writeProgram(program)]));
  return result.diagnostics;
}

describe('complete programs in the canvas sections', () => {
  it.each(programs)(
    'program %# (%s) checks clean next to its files',
    async (_heading, program) => {
      const errors = (await checkProgram(program)).filter(d => d.severity === 'error');
      expect(errors).toEqual([]);
    },
    60_000
  );

  it('§8.1.2 has no warnings', async () => {
    expect(PROGRAM_812, '§8.1.2 has a complete program').toBeDefined();
    const warnings = (await checkProgram(PROGRAM_812!)).filter(d => d.severity === 'warning');
    expect(warnings).toEqual([]);
  }, 60_000);

  it('§8.1.2 attaches what examples/canvas-globe/main.eligian attaches', () => {
    expect(PROGRAM_812, '§8.1.2 has a complete program').toBeDefined();
    const example = fs
      .readFileSync(path.join(CANVAS_GLOBE, 'main.eligian'), 'utf8')
      .replace(/\r\n?/g, '\n');
    const attached = PROGRAM_812!.match(/selectElement\(.*\)\n\s*addController\(.*\)/g)!;
    expect(attached).toHaveLength(3);
    for (const lines of attached) {
      const [select, add] = lines.split('\n').map(line => line.trim());
      const selector = /"(.*)"/.exec(select)![1];
      expect(example).toContain(`with "${selector}" { ${add} }`);
    }
  });

  it('§8.1.2 JSON is the compiler output', async () => {
    expect(PROGRAM_812, '§8.1.2 has a complete program').toBeDefined();
    const lines = SECTION_812.split('\n');
    const pathLine = lines.findIndex(line =>
      /^JSON path: `initActions\[\d+\]\.startOperations`/.test(line)
    );
    expect(pathLine, '§8.1.2 has the "JSON path:" line').toBeGreaterThanOrEqual(0);
    const index = Number(/initActions\[(\d+)\]/.exec(lines[pathLine])![1]);
    const json = fencedBlocks(lines.slice(pathLine + 1).join('\n'), 'json')[0];
    expect(json, 'a json block follows the "JSON path:" line').toBeDefined();

    const file = writeProgram(PROGRAM_812!);
    const { config } = await Effect.runPromise(
      compileWithMap(fs.readFileSync(file, 'utf8'), { sourceUri: file })
    );
    expect(normaliseIds(config.initActions[index].startOperations)).toEqual(JSON.parse(json.block));
  }, 60_000);
});
