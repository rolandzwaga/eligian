/**
 * Spec 067: `examples/live-quiz` in a real browser. A click in the phone's window raises a bar in
 * the stage's, and a phone that opens later gets the question that is on. As two bundles on
 * one address, with `eligian dev`, where each program has an address of its own, and with
 * `eligian present`, as in a room with phones.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { createMessageRelay } from '@eligian/shared-utils/message-relay';
import { Effect } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { createBundle } from '../bundler/index.js';
import type { BundleOptions } from '../bundler/types.js';
import { type DevServer, startDevServer } from '../dev/dev-server.js';
import { readBundle } from '../present/bundle.js';
import { startPresentServer } from '../present/present-server.js';
import { findBrowser, launchBrowser, type Tab } from '../render/browser.js';
import { serveDirectory } from '../render/session.js';
import { canRender, RENDER_LIMIT_MS } from './render-helpers.js';

/** Bundles of both programs, in a directory of their own */
async function makeBundles(options: BundleOptions = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'eligian-live-quiz-'));
  const [stage, phone] = ['stage', 'phone'].map(name => join(directory, name));
  await Promise.all(
    [stage, phone].map(outputDir =>
      Effect.runPromise(createBundle(example(basename(outputDir)), { ...options, outputDir }))
    )
  );
  const remove = () => rmSync(directory, { recursive: true, force: true });
  return { directory, stage, phone, remove };
}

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

async function playQuiz(
  stageUrl: string,
  phoneUrl: string,
  after?: (tabs: { stage: Tab; phone: Tab; open: (url: string) => Promise<Tab> }) => Promise<void>
) {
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
    await after?.({ stage, phone, open });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}

describe.skipIf(!canRender)('the live quiz', () => {
  it(
    'plays as two bundles on one address',
    async () => {
      const { directory, remove } = await makeBundles();
      const site = await serveDirectory(directory);
      try {
        await playQuiz(`${site.url}/stage/index.html`, `${site.url}/phone/index.html`);
      } finally {
        await site.close();
        remove();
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

  it(
    'plays with eligian present, one vote per phone, led from the phone of the speaker',
    async () => {
      const { stage, phone, remove } = await makeBundles({ speaker: true });
      const server = await startPresentServer({
        stage: await readBundle(stage),
        audience: await readBundle(phone),
        speaker: true,
        port: 0,
        host: '127.0.0.1',
      });
      try {
        await playQuiz(server.stageUrl, server.audienceUrl ?? '', async tabs => {
          await click(tabs.phone, '#a');
          await shows(tabs.stage, '#a .count', '1');
          // It gets the question again, and may tap again; the first one counts
          await tabs.phone.send('Page.reload');
          await shows(tabs.phone, '#question', 'How long does the hare sleep?');
          await click(tabs.phone, '#b');
          await new Promise(resolve => setTimeout(resolve, 500));
          expect(await textOf(tabs.stage, '#a .count')).toBe('1');
          expect(await textOf(tabs.stage, '#b .count')).toBe('0');

          const speaker = await tabs.open(server.speakerUrl ?? '');
          await shows(speaker, '#current', 'nap');
          expect(await speaker.evaluate(`document.querySelector('#open-stage').hidden`)).toBe(true);
          await click(speaker, '#back');
          await shows(tabs.stage, '#question', 'Who wins the race?');
          await shows(tabs.phone, '#question', 'Who wins the race?');
        });
      } finally {
        await server.close();
        remove();
      }
    },
    RENDER_LIMIT_MS
  );
});
