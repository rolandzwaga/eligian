/**
 * Spec 060 phase 5 (FR-010, FR-021, SC-016, SC-024; plan §8): the tour's canvas beats in
 * chapter 6 (Engine Reach). The scenario `__fixtures__/tour-canvas.scenario.json` seeks into
 * beat 10 and checks the canvas host and its pinned label have their controllers attached and
 * the two new code blocks are revealed; the controller chips of `#c5-fx-ctrl` name every
 * controller of the installed eligius (`data-controller`); the tour uses no shader; and no
 * text of the chapter still counts nine controllers.
 *
 * The smoke case spawns the built CLI (`bin/cli.js` imports `dist/cli.mjs`; `requireFreshBundle()`
 * first, so a stale bundle fails instead of testing old code).
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CONTROLLERS } from '@eligian/language/mcp';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';
import { requireFreshBundle } from './fresh-bundle.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..', '..');
const CLI = path.resolve(import.meta.dirname, '..', '..', 'bin', 'cli.js');
const TOUR = path.join(REPO_ROOT, 'examples', 'eligian-tour');
const SCENARIO = path.join(import.meta.dirname, '__fixtures__', 'tour-canvas.scenario.json');
const STORYBOARD = path.join('storyboards', 'chapter-06-engine-reach.md');

const read = (file: string): string =>
  fs.readFileSync(path.join(TOUR, file), 'utf8').replace(/\r\n/g, '\n');
const isComment = (line: string): boolean => /^\s*\/\//.test(line);

describe('the tour canvas (chapter 6)', () => {
  beforeAll(() => requireFreshBundle());

  it('the scenario reaches the canvas beats; controllers attached', () => {
    const result = spawnSync(
      process.execPath,
      [CLI, 'smoke', path.join(TOUR, 'tour.eligian'), '--scenario', SCENARIO],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  }, 180_000);

  it('the controller chips are the installed controllers', () => {
    const doc = new JSDOM(read('layout.html')).window.document;
    const names = [...doc.querySelectorAll('#c5-fx-ctrl .fx-chip')].map(
      chip => (chip as HTMLElement).dataset.controller
    );
    expect([...names].sort()).toEqual(CONTROLLERS.map(c => c.name).sort());
    expect(names).toHaveLength(CONTROLLERS.length);
  });

  it('the tour has no shader', () => {
    const files = fs.readdirSync(TOUR, { recursive: true, encoding: 'utf8' });
    expect(files.filter(file => /\.(frag|vert|glsl)$/i.test(file))).toEqual([]);
    const code = read('tour.eligian')
      .split('\n')
      .filter(line => !isComment(line));
    for (const pattern of ['template:', '.frag', 'shader']) {
      expect(
        code.filter(line => line.includes(pattern)),
        pattern
      ).toEqual([]);
    }
  });

  it('the tour names eleven controllers', () => {
    for (const file of ['tour.eligian', 'layout.html', STORYBOARD]) {
      const lines = read(file).split('\n');
      expect(
        lines.filter(line => /\bnine\b/i.test(line) && /controller/i.test(line)),
        file
      ).toEqual([]);
      for (const phrase of ['one of nine', 'nine chips', 'the nine controllers']) {
        expect(
          lines.filter(line => line.toLowerCase().includes(phrase)),
          `${file}: ${phrase}`
        ).toEqual([]);
      }
    }

    const program = read('tour.eligian').split('\n');
    // the texts are labels: callout / narrate name the element, locales.json has its text
    const texts = Object.entries(
      JSON.parse(read('locales.json')) as Record<
        string,
        { engine: Record<string, { say: string; note?: string }> }
      >
    );
    expect(program.some(line => line.includes('callout("#c5-cl-ctrl")'))).toBe(true);
    for (const [language, { engine }] of texts) {
      expect(engine.b6.note, language).toContain('CanvasController');
      expect(engine.b6.note, language).toContain('PinnedLabelController');
    }

    // the recap beat: the event whose label the open range revealing #c5-code-recap
    // starts from (`at bN.start.. revealBlock("#c5-code-recap")`)
    const reveal = program.find(
      line => !isComment(line) && line.includes('revealBlock("#c5-code-recap")')
    );
    const label = reveal?.match(/\bat\s+(\w+)\.start\.\./)?.[1];
    expect(label, 'the open range revealing #c5-code-recap').toBeDefined();
    const start = program.findIndex(
      line => !isComment(line) && new RegExp(`\\bas\\s+${label}\\s*\\[`).test(line)
    );
    expect(start, `the beat labelled ${label}`).toBeGreaterThan(-1);
    let end = start + 1;
    while (end < program.length && !/^\s*\]\s*$/.test(program[end])) end++;
    const narrate = program
      .slice(start, end)
      .find(line => !isComment(line) && line.includes('narrate('));
    expect(narrate, 'the recap narration').toBeDefined();
    expect(narrate).toContain(`narrate("#c5-say-${label}")`);
    for (const [language, { engine }] of texts) {
      expect(engine[label ?? ''].say, language).toMatch(/canvas/i);
    }
  });
});
