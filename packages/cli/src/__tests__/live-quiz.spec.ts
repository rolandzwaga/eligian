/**
 * Spec 067: `examples/live-quiz` in a real browser. A click in the phone's window raises a bar in
 * the stage's, and a phone that opens later gets the question that is on. Once as two bundles on
 * one address, and once with `eligian dev`, where each program has an address of its own.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Effect } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { createBundle } from '../bundler/index.js';
import { type DevServer, startDevServer } from '../dev/dev-server.js';
import { createMessageRelay } from '../dev/message-relay.js';
import { findBrowser, launchBrowser, type Tab } from '../render/browser.js';
import { serveDirectory } from '../render/render.js';
import { canRender, RENDER_LIMIT_MS } from './render-helpers.js';

const example = (name: string) =>
  resolve(import.meta.dirname, '../../../../examples/live-quiz', `${name}.eligian`);

const textOf = (tab: Tab, selector: string) =>
  tab.evaluate<string | undefined>(
    `document.querySelector(${JSON.stringify(selector)})?.textContent`
  );
const click = (tab: Tab, selector: string) =>
  tab.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const shows = (tab: Tab, selector: string, text: string) =>
  vi.waitFor(async () => expect(await textOf(tab, selector)).toBe(text), { timeout: 15_000 });

async function playQuiz(stageUrl: string, phoneUrl: string) {
  const browser = await launchBrowser(findBrowser());
  const errors: unknown[] = [];
  const open = async (url: string) => {
    const tab = await browser.openTab();
    tab.on('Runtime.exceptionThrown', error => errors.push(error));
    await tab.send('Page.navigate', { url });
    return tab;
  };
  try {
    const stage = await open(stageUrl);
    await shows(stage, '#question', 'Who wins the race?');

    // Opened later: the question was asked before
    const phone = await open(phoneUrl);
    await shows(phone, '#question', 'Who wins the race?');

    const barWidth = () =>
      stage.evaluate<number>(`document.querySelector('#b .bar').getBoundingClientRect().width`);
    const before = await barWidth();
    await click(phone, '#b');
    await shows(stage, '#b .count', '1');
    expect(await textOf(stage, '#a .count')).toBe('0');
    await vi.waitFor(async () => expect(await barWidth()).toBeGreaterThan(before + 20), 5000);

    await click(stage, '#to-nap');
    await shows(phone, '#question', 'How long does the hare sleep?');
    await shows(stage, '#b .count', '0');
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}

describe.skipIf(!canRender)('the live quiz', () => {
  it(
    'plays as two bundles on one address',
    async () => {
      const directory = mkdtempSync(join(tmpdir(), 'eligian-live-quiz-'));
      await Promise.all(
        ['stage', 'phone'].map(name =>
          Effect.runPromise(createBundle(example(name), { outputDir: join(directory, name) }))
        )
      );
      const site = await serveDirectory(directory);
      try {
        await playQuiz(`${site.url}/stage/index.html`, `${site.url}/phone/index.html`);
      } finally {
        await site.close();
        rmSync(directory, { recursive: true, force: true });
      }
    },
    RENDER_LIMIT_MS
  );

  it(
    'plays with eligian dev, on two addresses',
    async () => {
      const relay = createMessageRelay();
      const servers: DevServer[] = [];
      try {
        for (const name of ['stage', 'phone']) {
          servers.push(await startDevServer(example(name), { port: 0, relay }));
        }
        await playQuiz(servers[0].url, servers[1].url);
      } finally {
        await Promise.all(servers.map(server => server.close()));
      }
    },
    RENDER_LIMIT_MS
  );
});
