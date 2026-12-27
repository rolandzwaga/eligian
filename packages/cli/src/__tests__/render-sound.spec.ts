/**
 * The sound of `eligian render` (spec 063) with a real browser: two tones go in, and the sound track
 * of the video has to hold each at its time and with its loudness.
 *
 * Needs the build (dist/render-*.js) and a Chrome or Edge. Without a browser it is skipped, but not
 * in CI, whose runners have one.
 */
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserCandidates, findBrowser, launchBrowser } from '../render/browser.js';
import { type RenderOptions, renderVideo } from '../render/render.js';
import { serveFile } from '../serve-file.js';

const fixtures = resolve(import.meta.dirname, '__fixtures__/render');
const built = existsSync(resolve(import.meta.dirname, '../../dist/render-encoder.js'));
const hasBrowser = browserCandidates().some(file => existsSync(file)) || !!process.env.CI;
const LIMIT_MS = 90_000;

const RATE = 48_000;
const LOW = 440;
const HIGH = 2000;
const LOUD = 0.4;
/** Of low.wav; the tone starts after `SILENCE` and goes on to the end */
const LENGTH = 3;
const SILENCE = 0.5;
const FPS = 10;

let directory: string;
const render = (
  output: string,
  more: Partial<RenderOptions> = {},
  entry = join(directory, 'two-sounds.eligian')
) =>
  renderVideo(entry, {
    output: join(directory, output),
    width: 64,
    height: 36,
    fps: FPS,
    ...more,
  });

/** A mono WAV of 16 bits with one tone */
function tone(frequency: number, seconds: number, silence = 0): Buffer {
  const samples = Math.round(seconds * RATE);
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = Math.round(silence * RATE); i < samples; i++) {
    wav.writeInt16LE(
      Math.round(LOUD * 32767 * Math.sin((2 * Math.PI * frequency * i) / RATE)),
      44 + i * 2
    );
  }
  return wav;
}

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'eligian-render-sound-'));
  for (const name of ['two-sounds.eligian', 'two-sounds.html', 'two-sounds.ts']) {
    copyFileSync(join(fixtures, name), join(directory, name));
  }
  writeFileSync(join(directory, 'low.wav'), tone(LOW, LENGTH, SILENCE));
  writeFileSync(join(directory, 'high.wav'), tone(HIGH, LENGTH));
});
afterAll(() => rmSync(directory, { recursive: true, force: true }));

/** The first channel of the sound track; undefined for a video without one */
async function soundOf(file: string): Promise<Float32Array | undefined> {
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
    const base64 = await tab.evaluate<string | null>(`(async () => {
      const file = await (await fetch('/video')).arrayBuffer();
      const context = new OfflineAudioContext(1, 1, ${RATE});
      const sound = await context.decodeAudioData(file).catch(() => null);
      if (!sound) return null;
      const bytes = new Uint8Array(sound.getChannelData(0).slice().buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return btoa(text);
    })()`);
    if (base64 === null) return undefined;
    const bytes = Buffer.from(base64, 'base64');
    return new Float32Array(new Uint8Array(bytes).buffer);
  } finally {
    await browser.close();
    server.close();
    server.closeAllConnections();
  }
}

/** How loud one frequency is in the 0.1 s from `time` on (Goertzel) */
function loudness(samples: Float32Array, frequency: number, time: number): number {
  const first = Math.round(time * RATE);
  const count = RATE / 10;
  let real = 0;
  let imaginary = 0;
  for (let i = 0; i < count; i++) {
    const angle = (2 * Math.PI * frequency * i) / RATE;
    real += (samples[first + i] ?? 0) * Math.cos(angle);
    imaginary += (samples[first + i] ?? 0) * Math.sin(angle);
  }
  return (2 * Math.hypot(real, imaginary)) / count;
}

/** The moment at which the sound starts */
const onset = (samples: Float32Array) =>
  samples.findIndex(sample => Math.abs(sample) > LOUD / 4) / RATE;

describe.skipIf(!built || !hasBrowser)('the sound of eligian render', { concurrent: true }, () => {
  it(
    'has every sound at its time and with its loudness, to the end',
    async () => {
      const warnings: string[] = [];
      const result = await render('all.mp4', { onWarning: text => warnings.push(text) });
      // As long as the recording: the program does not say how long that is
      expect(result).toMatchObject({ frames: LENGTH * FPS, length: LENGTH });
      // Chrome has no AAC encoder on Linux, and then says that the sound is Opus
      expect(warnings.filter(text => !text.includes('Opus'))).toEqual([]);

      const samples = (await soundOf(result.output))!;
      expect(Math.abs(onset(samples) - SILENCE)).toBeLessThan(0.02);
      for (const time of [0.6, 1.4, 2.2, 2.85]) {
        expect(loudness(samples, LOW, time), `low at ${time}`).toBeCloseTo(LOUD, 1);
      }
      expect(loudness(samples, HIGH, 0.8)).toBeLessThan(0.01);
      expect(loudness(samples, HIGH, 1.4)).toBeCloseTo(LOUD / 2, 1);
      expect(loudness(samples, HIGH, 2.2)).toBeLessThan(0.01);
    },
    LIMIT_MS
  );

  it(
    'starts in the middle of a sound with --from',
    async () => {
      const result = await render('part.mp4', { from: 1.5, to: 2.5 });
      const samples = (await soundOf(result.output))!;
      expect(loudness(samples, LOW, 0.1)).toBeCloseTo(LOUD, 1);
      expect(loudness(samples, HIGH, 0.1)).toBeCloseTo(LOUD / 2, 1);
      expect(loudness(samples, HIGH, 0.7)).toBeLessThan(0.01);
    },
    LIMIT_MS
  );

  it(
    'is not there when nothing in the presentation has sound',
    async () => {
      const warnings: string[] = [];
      const { output } = await render(
        'box.mp4',
        { to: 0.5, onWarning: text => warnings.push(text) },
        join(fixtures, 'moving-box.eligian')
      );
      expect(warnings).toEqual([]);
      expect(await soundOf(output)).toBeUndefined();
    },
    LIMIT_MS
  );

  it(
    'is missed with a warning when it came out of nowhere, in a video without a sound track',
    async () => {
      const data = `data:audio/wav;base64,${tone(HIGH, 0.5).toString('base64')}`;
      writeFileSync(join(directory, 'late.html'), '<div id="stage"></div>');
      writeFileSync(
        join(directory, 'late.ts'),
        `export const operations = { playLate: (data: object) => { void new Audio('${data}').play(); return data; } };`
      );
      writeFileSync(
        join(directory, 'late.eligian'),
        `layout "./late.html"
extensions "./late.ts" { operation playLate() }
timeline "late" in "#stage" using raf duration 1s { at 0.2s.. [ playLate() ] [ ] }`
      );
      const warnings: string[] = [];
      await render(
        'late.mp4',
        { onWarning: text => warnings.push(text) },
        join(directory, 'late.eligian')
      );
      expect(warnings.join()).toMatch(/sound of .+ is not in the video: the page did not have it/);
    },
    LIMIT_MS
  );

  it(
    'is not there with --no-sound',
    async () => {
      const result = await render('silent.mp4', { sound: false, to: 0.5 });
      expect(await soundOf(result.output)).toBeUndefined();
    },
    LIMIT_MS
  );
});
