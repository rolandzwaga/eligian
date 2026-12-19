/**
 * The tour's beat map (examples/eligian-tour/tour.css, "Beat map"): on a narrow
 * screen a chapter merges its code and effect panes into one column ordered by
 * beat, so each effect sits under the code block of its beat. The map is written
 * by hand; this spec derives it from tour.eligian and fails when the two differ,
 * or when a block in layout.html has no beat (it would sort to the top).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

const TOUR = path.resolve(__dirname, '..', '..', '..', '..', 'examples', 'eligian-tour');
const read = (file: string) => fs.readFileSync(path.join(TOUR, file), 'utf8');

/**
 * Per timeline, in source order: a `revealBlock("#id")` starts the next beat and
 * a `demo("#id")` joins the current one. A block keeps the beat of its first
 * reveal. Comment lines are skipped.
 */
function beatsFromProgram(source: string): Map<string, number> {
  const beats = new Map<string, number>();
  let beat = 0;
  for (const line of source.split('\n')) {
    if (/^timeline "/.test(line)) {
      beat = 0;
      continue;
    }
    if (/^\s*\/\//.test(line)) continue;
    for (const match of line.matchAll(/\b(revealBlock|demo)\("#([\w-]+)"\)/g)) {
      const [, call, id] = match;
      if (call === 'revealBlock') beat++;
      if (!beats.has(id)) beats.set(id, beat);
    }
  }
  return beats;
}

/** The `#a, #b { --beat: n; }` lines of tour.css. */
function beatsFromCss(css: string): Map<string, number> {
  const beats = new Map<string, number>();
  for (const match of css.matchAll(/^(#[\w-]+(?:,\s*#[\w-]+)*)\s*\{\s*--beat:\s*(\d+);\s*\}$/gm)) {
    for (const selector of match[1].split(',')) {
      const id = selector.trim().slice(1);
      expect(beats.has(id), `${id} has two lines in the beat map`).toBe(false);
      beats.set(id, Number(match[2]));
    }
  }
  return beats;
}

describe('tour beat map', () => {
  const program = beatsFromProgram(read('tour.eligian'));
  const css = beatsFromCss(read('tour.css'));

  it('finds the reveals in tour.eligian', () => {
    expect(program.size).toBeGreaterThan(100);
  });

  it('gives every revealed block the beat tour.eligian reveals it in', () => {
    expect(Object.fromEntries(css)).toEqual(Object.fromEntries(program));
  });

  it('gives every code block and effect in a chapter pane a beat', () => {
    const { document } = new JSDOM(read('layout.html')).window;
    const blocks = [...document.querySelectorAll('.code-pane > *, .effect-pane > *')];
    expect(blocks.length).toBeGreaterThan(100);
    const missing = blocks
      .map(block => block.id || block.outerHTML.slice(0, 60))
      .filter(id => !css.has(id));
    expect(missing).toEqual([]);
  });
});
