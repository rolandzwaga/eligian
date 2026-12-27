/**
 * `eligian render` with a real browser (spec 063): the video is played again, and a box in it has to
 * be where the CSS transition has it at that time.
 *
 * Needs the build (dist/render-*.js) and a Chrome or Edge. Without a browser it is skipped, but not
 * in CI, whose runners have one.
 */
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserCandidates, findBrowser, launchBrowser } from '../render/browser.js';
import { type RenderOptions, renderVideo } from '../render/render.js';
import { serveFile } from '../serve-file.js';

const fixtures = resolve(import.meta.dirname, '__fixtures__');
const built = existsSync(resolve(import.meta.dirname, '../../dist/render-encoder.js'));
const hasBrowser = browserCandidates().some(file => existsSync(file)) || !!process.env.CI;
const LIMIT_MS = 90_000;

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

/** Where the white box starts and ends in the frames of a video, and how long the video is */
async function boxes(file: string, times: readonly number[]) {
  const server = http.createServer((request, response) => {
    if (request.url === '/video') void serveFile(file, request, response);
    else response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html>');
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const browser = await launchBrowser(findBrowser());
  try {
    const tab = await browser.openTab();
    const loaded = tab.once('Page.loadEventFired');
    await tab.send('Page.navigate', {
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    });
    await loaded;
    return await tab.evaluate<{
      duration: number;
      found: (readonly [number, number])[];
    }>(`(async () => {
      const video = document.createElement('video');
      video.muted = true;
      video.src = '/video';
      await new Promise((ok, no) => { video.onloadeddata = ok; video.onerror = () => no(new Error(video.error.message)); });
      const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
      const context = canvas.getContext('2d');
      const found = [];
      for (const time of ${JSON.stringify(times)}) {
        await new Promise(ok => { video.onseeked = ok; video.currentTime = time; });
        context.drawImage(video, 0, 0);
        const { data } = context.getImageData(0, 90, canvas.width, 1);
        const white = [...Array(canvas.width).keys()].filter(x => data[x * 4] > 128);
        found.push([white[0], white[white.length - 1] + 1]);
      }
      return { duration: video.duration, found };
    })()`);
  } finally {
    await browser.close();
    server.close();
    server.closeAllConnections();
  }
}

describe.skipIf(!built || !hasBrowser)('eligian render', () => {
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
      const { duration, found } = await boxes(result.output, [0.05, 0.55, 0.75, 1.05, 1.45, 1.95]);
      expect(duration).toBeCloseTo(2, 1);
      const expected = [0, 0, 40, 100, 180, 200];
      for (const [index, left] of expected.entries()) {
        expect(Math.abs(found[index][0] - left), `frame ${index}: ${found[index]}`).toBeLessThan(3);
        expect(Math.abs(found[index][1] - left - 40)).toBeLessThan(3);
      }
    },
    LIMIT_MS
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
      const { found } = await boxes(result.output, [0.05]);
      expect(Math.abs(found[0][0] - 100)).toBeLessThan(3);
    },
    LIMIT_MS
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
    LIMIT_MS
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
    LIMIT_MS
  );

  it('does not replace a video without --force', async () => {
    writeFileSync(join(directory, 'kept.mp4'), 'mine');
    const entry = join(fixtures, 'render/moving-box.eligian');
    await expect(renderVideo(entry, options('kept.mp4'))).rejects.toThrow(/--force/);
  });
});
