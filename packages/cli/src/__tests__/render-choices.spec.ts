/**
 * What `eligian render` shows of a program (spec 063), with a real browser: the timeline, the route
 * and the language that were asked for, and no player controls.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RenderOptions, renderVideo } from '../render/render.js';
import { canRender, RENDER_LIMIT_MS, whiteOnRow } from './render-helpers.js';

const entry = resolve(import.meta.dirname, '__fixtures__/render/player.eligian');
/** Of player.css: the player, the word in "second", and the room that only the video has */
const PLAYER_END = 320;
const SECOND_LEFT = 100;
const ROOM = 20;

let directory: string;
const render = async (name: string, options: Partial<RenderOptions>) => {
  const warnings: string[] = [];
  const result = await renderVideo(entry, {
    output: join(directory, name),
    width: 320,
    height: 180,
    fps: 10,
    onWarning: text => warnings.push(text),
    ...options,
  });
  const { found } = await whiteOnRow(result.output, [0.05, 0.15, 0.25, 0.85], 90);
  // Every frame shows the same; the message has them all
  expect(new Set(found.map(String)).size, `${name}: ${JSON.stringify({ found, warnings })}`).toBe(
    1
  );
  return { result, warnings, left: found[0][0], right: found[0][1] };
};

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'eligian-render-choices-'));
});
afterAll(() => rmSync(directory, { recursive: true, force: true }));

describe.skipIf(!canRender)('what eligian render shows', { concurrent: true }, () => {
  it(
    'is the first timeline in the first language, without the player',
    async () => {
      const { left, result, right, warnings } = await render('first.mp4', { hide: '#nothing' });
      expect(result.length).toBe(1);
      expect(Math.abs(left - ROOM)).toBeLessThan(3);
      // Two letters
      expect(right - left).toBeLessThan(40);
      expect(warnings).toEqual(['--hide: nothing in the presentation matches "#nothing"']);
    },
    RENDER_LIMIT_MS
  );

  it(
    'is the rest of the timeline of a route, in another language',
    async () => {
      const { left, result, right } = await render('route.mp4', { route: 'later', language: 'fr' });
      expect(result.length).toBe(1);
      expect(Math.abs(left - SECOND_LEFT - ROOM)).toBeLessThan(3);
      // Eight letters
      expect(right - left).toBeGreaterThan(60);
      expect(right).toBeLessThan(PLAYER_END - 20);
    },
    RENDER_LIMIT_MS
  );

  it(
    'is the page as it is on the web with --keep-controls',
    async () => {
      const { left, result, right } = await render('kept.mp4', {
        timeline: 'second',
        keepControls: true,
      });
      expect(result.length).toBe(2);
      expect([left, right]).toEqual([SECOND_LEFT, PLAYER_END]);
    },
    RENDER_LIMIT_MS
  );
});
