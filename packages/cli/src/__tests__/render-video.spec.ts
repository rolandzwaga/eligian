/**
 * `eligian render` with a real browser (spec 063): the video is played again, and a box in it has to
 * be where the CSS transition has it at that time.
 */
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RenderOptions, renderVideo } from '../render/render.js';
import { canRender, RENDER_LIMIT_MS, whiteOnRow } from './render-helpers.js';

const fixtures = resolve(import.meta.dirname, '__fixtures__');

let directory: string;
const options = (name: string): RenderOptions => ({
  output: join(directory, name),
  width: 320,
  height: 180,
  fps: 10,
});

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'eligian-render-spec-'));
});
afterAll(() => rmSync(directory, { recursive: true, force: true }));

describe.skipIf(!canRender)('eligian render', () => {
  it(
    'makes a video in which every frame has its own moment',
    async () => {
      const warnings: string[] = [];
      const progress: number[] = [];
      const result = await renderVideo(join(fixtures, 'render/moving-box.eligian'), {
        ...options('box.mp4'),
        onWarning: text => warnings.push(text),
        onProgress: done => progress.push(done),
      });
      expect(result).toMatchObject({ frames: 20, length: 2 });
      expect(warnings).toEqual([]);
      expect(progress).toHaveLength(20);

      // In the middle of a frame of 0.1 s; the transition goes 200 pixels in the second after 0.5 s
      const { duration, found } = await whiteOnRow(
        result.output,
        [0.05, 0.55, 0.75, 1.05, 1.45, 1.95],
        90
      );
      expect(duration).toBeCloseTo(2, 1);
      const expected = [0, 0, 40, 100, 180, 200];
      for (const [index, left] of expected.entries()) {
        const seen = `frame ${index}: ${found[index]}`;
        expect(Math.abs(found[index][0] - left), seen).toBeLessThan(3);
        expect(Math.abs(found[index][1] - left - 40), seen).toBeLessThan(3);
      }
    },
    RENDER_LIMIT_MS
  );

  it(
    'starts in the middle with what happened before',
    async () => {
      const result = await renderVideo(join(fixtures, 'render/moving-box.eligian'), {
        ...options('part.mp4'),
        from: 1,
        to: 1.5,
      });
      expect(result).toMatchObject({ frames: 5, length: 0.5 });
      const { found } = await whiteOnRow(result.output, [0.05], 90);
      expect(Math.abs(found[0][0] - 100)).toBeLessThan(3);
    },
    RENDER_LIMIT_MS
  );

  it(
    'stops at an error of the engine, with its place, and leaves no file',
    async () => {
      const entry = join(fixtures, 'dev-runtime-error/main.eligian');
      await expect(renderVideo(entry, options('broken.mp4'))).rejects.toThrow(
        /runtime error: .+ at .+\.eligian:\d+:\d+/
      );
      expect(readdirSync(directory).filter(name => name.startsWith('broken'))).toEqual([]);
    },
    RENDER_LIMIT_MS
  );

  it(
    'stops when it is told to, and leaves no file',
    async () => {
      const controller = new AbortController();
      const rendering = renderVideo(join(fixtures, 'render/moving-box.eligian'), {
        ...options('stopped.mp4'),
        signal: controller.signal,
        onProgress: done => done === 3 && controller.abort(),
      });
      await expect(rendering).rejects.toThrow('stopped');
      expect(readdirSync(directory).filter(name => name.startsWith('stopped'))).toEqual([]);
    },
    RENDER_LIMIT_MS
  );

  it('does not replace a video without --force', async () => {
    writeFileSync(join(directory, 'kept.mp4'), 'mine');
    const entry = join(fixtures, 'render/moving-box.eligian');
    await expect(renderVideo(entry, options('kept.mp4'))).rejects.toThrow(/--force/);
  });
});
