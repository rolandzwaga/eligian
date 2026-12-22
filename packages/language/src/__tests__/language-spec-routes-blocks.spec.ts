/**
 * Spec 061 phase 4 (FR-001, FR-003; SC-002): the `eligian` blocks of the part "Routes" of
 * LANGUAGE_SPEC.md §6.1. A complete program checks with no error and no warning next to the files
 * it names, a fragment parses in a timeline body, and the JSON block is the `routes` the compiler
 * writes for the program above it. The text of the part is checked by `language-spec-routes.spec.ts`.
 *
 * `checkFiles` shares one Langium workspace, so the cases run one after another.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, describe, expect, it } from 'vitest';
import { checkFiles } from '../compiler/pipeline/check.js';
import { compileWithMap } from '../compiler/pipeline.js';
import { createTestContext } from './test-helpers.js';

const SPEC = fs
  .readFileSync(path.resolve(__dirname, '../../../../LANGUAGE_SPEC.md'), 'utf8')
  .replace(/\r\n?/g, '\n');

interface Fence {
  readonly lang: string;
  readonly body: string;
}

/** The fenced code blocks of `text`, in order. */
function fencesOf(text: string): Fence[] {
  return [...text.matchAll(/^```(\S*)[ \t]*\n([\s\S]*?)^```[ \t]*$/gm)].map(([, lang, body]) => ({
    lang,
    body,
  }));
}

/**
 * The section from the line that starts with `headingPrefix` to the next heading of the same or a
 * higher level (lines inside code fences are not headings). Throws when the heading is missing.
 */
function sectionOf(spec: string, headingPrefix: string): string {
  const lines = spec.split('\n');
  const start = lines.findIndex(line => line.startsWith(headingPrefix));
  if (start < 0) throw new Error(`LANGUAGE_SPEC.md has no heading "${headingPrefix}"`);
  const level = /^#+/.exec(headingPrefix)![0].length;
  const heading = new RegExp(`^#{1,${level}} `);
  let inFence = false;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^```/.test(lines[i])) inFence = !inFence;
    else if (!inFence && heading.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** The first block of `lang` in the section under `headingPrefix`. */
function blockOf(headingPrefix: string, lang: string): string {
  const fence = fencesOf(sectionOf(SPEC, headingPrefix)).find(f => f.lang === lang);
  if (!fence) throw new Error(`"${headingPrefix}" has no ${lang} block`);
  return fence.body;
}

const isProgram = (block: string): boolean => /^timeline\s+"/m.test(block);

// Computed at collection time (it.each needs the lists): a missing section throws, a red run
const FENCES = fencesOf(sectionOf(SPEC, '#### Routes'));
const BLOCKS = FENCES.filter(fence => fence.lang === 'eligian').map(fence => fence.body);
const PROGRAMS = BLOCKS.filter(isProgram);
const FRAGMENTS = BLOCKS.filter(block => !isProgram(block));

/** The part says which files the program with every option is compiled next to: those of §11.2. */
const OPTIONS_FILES: Readonly<Record<string, string>> = {
  'layout.html': blockOf('### 11.2', 'html'),
  'styles.css': blockOf('### 11.2', 'css'),
  'locales.json': JSON.stringify({ 'en-US': { menu: { chapter1: 'Chapter 1' } } }),
};

/** What the two programs of the authoring rule select, and the class they toggle. */
const RULE_FILES: Readonly<Record<string, string>> = {
  'layout.html': `<div id="stage">
  <section id="hub"><button id="go">Go</button></section>
  <section id="chapter">
    <h1 id="title">Chapter</h1>
    <p id="text">Summary</p>
  </section>
</div>
`,
  'styles.css': '.in {\n  opacity: 1;\n}\n',
};

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Writes `program` to `<temp>/main.eligian` next to the files it names; returns its path. */
function writeProgram(program: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lang-spec-routes-'));
  tempDirs.push(dir);
  const files = program.includes('in "#app"') ? OPTIONS_FILES : RULE_FILES;
  for (const [, name] of program.matchAll(/^(?:layout|styles|locales)\s+"\.\/([^"]+)"/gm)) {
    expect(files[name], `no content for "./${name}"`).toBeDefined();
    fs.writeFileSync(path.join(dir, name), files[name]);
  }
  const file = path.join(dir, 'main.eligian');
  fs.writeFileSync(file, program);
  return file;
}

describe('the examples of "Routes" (spec 061 phase 4)', () => {
  it('are at least three programs and one fragment', () => {
    expect(PROGRAMS.length).toBeGreaterThanOrEqual(3);
    expect(FRAGMENTS.length).toBeGreaterThanOrEqual(1);
  });

  it.each(PROGRAMS)(
    'program %# checks with no error and no warning',
    async program => {
      const results = await Effect.runPromise(checkFiles([writeProgram(program)]));
      expect(results).toHaveLength(1);
      const findings = results[0].diagnostics.filter(
        ({ severity }) => severity === 'error' || severity === 'warning'
      );
      expect(findings).toEqual([]);
    },
    60_000
  );

  it.each(FRAGMENTS)('fragment %# parses in a timeline body', async fragment => {
    const { parseResult } = await createTestContext().parse(
      `timeline "main" in "#app" using raf {\n${fragment}}\n`
    );
    expect(parseResult.lexerErrors).toEqual([]);
    expect(parseResult.parserErrors).toEqual([]);
  });

  it('the JSON block is the compiled routes of the program above it', async () => {
    const jsonBlocks = FENCES.filter(fence => fence.lang === 'json');
    expect(jsonBlocks).toHaveLength(1);
    const above = FENCES.slice(0, FENCES.indexOf(jsonBlocks[0]));
    const program = above.filter(({ lang, body }) => lang === 'eligian' && isProgram(body)).pop();
    expect(program, 'a program stands above the JSON block').toBeDefined();

    const file = writeProgram(program!.body);
    const { config } = await Effect.runPromise(compileWithMap(program!.body, { sourceUri: file }));
    expect(config.routes).toEqual(JSON.parse(jsonBlocks[0].body));
  }, 60_000);
});
