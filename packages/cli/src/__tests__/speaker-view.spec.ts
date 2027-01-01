/**
 * Spec 067, phase 4: the speaker view in a real browser. The speaker's window controls the stage's
 * and shows where that is, with `eligian dev` and as a bundle; either window may be reloaded.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Effect } from 'effect';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBundle } from '../bundler/index.js';
import { startDevServer } from '../dev/dev-server.js';
import { findBrowser, launchBrowser, type Tab } from '../render/browser.js';
import { serveDirectory } from '../render/session.js';
import { canRender, RENDER_LIMIT_MS } from './render-helpers.js';

const DECK = resolve(import.meta.dirname, '../../../../examples/slide-deck/main.eligian');

/** Two timelines that time moves, with marks and a route */
const CHAPTERS = `layout "./layout.html"
styles "./styles.css"
timeline "one" in "#stage" using raf {
  route "start" at 0s label "Start"
  at 0s..60s [ selectElement("#box") setElementContent("one") ]
  note "Hello" at 0s
  mark middle at 30s
  note "Half way" at middle
  note "Almost" at 50s
}
timeline "two" in "#stage" using raf {
  at 0s..1s as short [ selectElement("#box") setElementContent("two") ]
  mark second at 0.2s
  note "The end" at short.end
}
`;

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const undo of cleanup.splice(0).reverse()) await undo();
});

function project(source: string): string {
  const directory = mkdtempSync(join(tmpdir(), 'eligian-speaker-'));
  cleanup.push(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, 'layout.html'), '<div id="box"></div>');
  writeFileSync(join(directory, 'styles.css'), '#stage {} #box {}');
  const file = join(directory, 'main.eligian');
  writeFileSync(file, source);
  return file;
}

async function openWindows(stageUrl: string, speakerUrl: string) {
  const browser = await launchBrowser(findBrowser());
  cleanup.push(browser.close);
  const errors: unknown[] = [];
  const open = async (url: string) => {
    const tab = await browser.openTab();
    tab.on('Runtime.exceptionThrown', error => errors.push(error));
    await tab.send('Page.navigate', { url });
    return tab;
  };
  const speaker = await open(speakerUrl);
  const text = (id: string) =>
    speaker.evaluate<string>(`document.getElementById('${id}')?.textContent ?? ''`);
  const shows = (id: string, expected: string | RegExp) =>
    vi.waitFor(async () => expect(await text(id)).toMatch(expected), { timeout: 15_000 });
  const click = (selector: string) =>
    speaker.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const stops = () =>
    speaker.evaluate<string[]>(
      `[...document.querySelectorAll('#stops button')].map(button => (button.ariaCurrent ? '> ' : '') + button.textContent)`
    );
  return { errors, speaker, shows, text, click, stops, openStage: () => open(stageUrl) };
}

const press = async (tab: Tab, key: string) => {
  for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key });
};
const reload = async (tab: Tab) => {
  await tab.evaluate('window.isOld = true, void setTimeout(() => location.reload(), 0)');
  await vi.waitFor(async () => expect(await tab.evaluate('window.isOld')).toBeUndefined(), 15_000);
};

/** The talk of the slide deck, with a reload of each window halfway. */
async function giveTalk(stageUrl: string, speakerUrl: string) {
  const { errors, speaker, shows, text, click, stops, openStage } = await openWindows(
    stageUrl,
    speakerUrl
  );
  await shows('status', /not open yet/);
  const stage = await openStage();
  const slide = () => stage.evaluate<string>(`document.querySelector('.on')?.id`);
  const isOn = (id: string) =>
    vi.waitFor(async () => expect(await slide()).toBe(id), { timeout: 15_000 });

  await shows('status', /^The stage is on\.$/);
  await shows('note', /^Welcome everybody/);
  await shows('current', /^Start$/);
  await shows('next-stop', /^The lead$/);
  await shows('next-note', /^Wait for the laugh/);
  expect(await text('elapsed')).toBe('0:00');
  expect(await stops()).toEqual(['> Start', 'The lead', 'The nap', 'The sprint', 'The finish']);

  // Two presses in a row are two slides
  await speaker.evaluate(
    `document.getElementById('next').click(), document.getElementById('next').click()`
  );
  await isOn('nap');
  await shows('note', /^Let it be quiet/);
  await click('#back');
  await isOn('lead');

  await reload(stage);
  await vi.waitFor(async () => expect(await slide()).toBe('lead'), { timeout: 15_000 });
  await shows('current', /^The lead$/);
  await reload(speaker);
  await shows('current', /^The lead$/);
  expect(await text('elapsed')).toMatch(/^0:\d\d$/);

  // A stop of the list, a presenter's remote, and the keys of the stage itself
  await click('#stops li:nth-child(5) button');
  await isOn('finish');
  await shows('next-stop', /last stop/);
  expect(
    await speaker.evaluate(`document.getElementById('next').getAttribute('aria-disabled')`)
  ).toBe('true');
  await press(speaker, 'PageUp');
  await isOn('sprint');
  await press(stage, 'ArrowLeft');
  await shows('current', /^The nap$/);

  // The audience never gets the notes
  expect(await stage.evaluate(`document.documentElement.outerHTML`)).not.toContain('Welcome');

  await stage.send('Page.navigate', { url: 'about:blank' });
  await shows('status', /does not answer/);
  await openStage();
  await shows('status', /^The stage is on\.$/);
  expect(errors).toEqual([]);
}

describe.skipIf(!canRender)('the speaker view', () => {
  it(
    'gives a talk with eligian dev',
    async () => {
      const server = await startDevServer(DECK, { port: 0 });
      cleanup.push(server.close);
      expect(server.hasNotes).toBe(true);
      await giveTalk(server.url, `${server.url}speaker`);
    },
    RENDER_LIMIT_MS
  );

  it(
    'gives a talk with a bundle',
    async () => {
      const directory = mkdtempSync(join(tmpdir(), 'eligian-speaker-'));
      cleanup.push(() => rmSync(directory, { recursive: true, force: true }));
      const bundle = (speaker: boolean) =>
        Effect.runPromise(createBundle(DECK, { outputDir: directory, force: true, speaker }));
      const { files } = await bundle(true);
      expect(files.map(file => file.path)).toContain('speaker.html');
      const page = (name: string) => readFileSync(join(directory, name), 'utf8');
      expect(page('speaker.html')).toContain('Welcome everybody');
      for (const name of ['index.html', 'bundle.js']) expect(page(name)).not.toContain('Welcome');

      const site = await serveDirectory(directory);
      cleanup.push(site.close);
      await giveTalk(`${site.url}/index.html`, `${site.url}/speaker.html`);

      // Without the option, also over the same directory: no speaker view and nothing that answers
      await bundle(false);
      expect(() => page('speaker.html')).toThrow('ENOENT');
      expect(page('index.html')).not.toContain('eligian-speaker');
    },
    RENDER_LIMIT_MS
  );

  it(
    'plays, pauses and jumps over timelines that time moves, and follows a change of the notes',
    async () => {
      const file = project(CHAPTERS);
      const server = await startDevServer(file, { port: 0 });
      cleanup.push(server.close);
      const { errors, speaker, shows, text, click, stops, openStage } = await openWindows(
        server.url,
        `${server.url}speaker`
      );
      const stage = await openStage();
      const box = () => stage.evaluate<string>(`document.getElementById('box')?.textContent`);

      await shows('status', /^The stage plays\.$/);
      await shows('left', /^0:5\d$/);
      expect(await stops()).toEqual(['> Start 0:00', 'middle 0:30', 'second 0:00']);

      await click('#play');
      await shows('status', /^The stage is paused\.$/);
      expect(await text('play')).toBe('Play');
      // A paused stage stays paused at the stop
      await click('#next');
      await shows('note', /^Half way$/);
      await shows('left', /^0:30$/);
      expect(await text('until')).toBe('');
      await shows('next-note', /^Almost$/);
      await shows('status', /^The stage is paused\.$/);

      await press(speaker, ' ');
      await shows('status', /^The stage plays\.$/);
      await click('#next');
      await vi.waitFor(async () => expect(await box()).toBe('two'), { timeout: 15_000 });
      await shows('status', /^The stage is at the end\.$/);
      await shows('note', /^The end$/);
      await shows('left', /^0:00$/);
      // From the end the jump plays, or the speaker would have to press Play every time
      await click('#stops button');
      await shows('status', /^The stage plays\.$/);
      await shows('note', /^Hello$/);
      await vi.waitFor(async () => expect(await box()).toBe('one'), { timeout: 15_000 });

      writeFileSync(file, CHAPTERS.replace('"Hello"', '"Good evening"'));
      await shows('note', /^Good evening$/);
      expect(errors).toEqual([]);
    },
    RENDER_LIMIT_MS
  );

  it(
    'has no accessibility problems, also in a small window',
    async () => {
      const server = await startDevServer(project(CHAPTERS), { port: 0 });
      cleanup.push(server.close);
      const { speaker, shows, openStage } = await openWindows(server.url, `${server.url}speaker`);
      const axe = readFileSync(
        createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
        'utf8'
      );
      const problems = async () => {
        await speaker.evaluate(`${axe};undefined`);
        return speaker.evaluate(
          `axe.run().then(({ violations }) => violations.map(({ id, nodes }) => [id, nodes.map(node => node.html)]))`
        );
      };
      expect(await problems()).toEqual([]);
      await openStage();
      await shows('status', /^The stage plays\.$/);
      expect(await problems()).toEqual([]);

      await speaker.send('Emulation.setDeviceMetricsOverride', {
        width: 360,
        height: 640,
        deviceScaleFactor: 1,
        mobile: true,
      });
      expect(await problems()).toEqual([]);
      expect(await speaker.evaluate('document.documentElement.scrollWidth')).toBe(360);
    },
    RENDER_LIMIT_MS
  );
});
