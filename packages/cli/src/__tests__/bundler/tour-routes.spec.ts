/**
 * Spec 061 phase 4 (FR-020 to FR-023, SC-010): the bundled tour in jsdom. Every chapter opens and
 * plays from its address, a card of the hub plays its chapter, Back and Forward go between a
 * chapter and the hub, and the link in *Engine Reach* opens *Logic*. The tour is bundled once with
 * `createBundle`; every case evaluates the bundle in a jsdom window of its own, opened at the hash
 * under test, and ends with 0 errors on the page.
 *
 * What the routes, cards and keys compile to is covered by `../tour-route-map.spec.ts`; playback
 * across a route boundary by `bundle-routes.spec.ts`.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import type { IEligiusEngine } from 'eligius';
import { JSDOM, VirtualConsole } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createBundle } from '../../bundler/index.js';
import { compileFile } from '../../compile-file.js';
import { installCanvasContexts } from '../../smoke/canvas-contexts.js';
import { stubMissingBrowserApis } from '../../smoke/dom-environment.js';

const MAIN = path.resolve(import.meta.dirname, '../../../../../examples/eligian-tour/tour.eligian');

interface Place {
  readonly route: string;
  readonly timeline: string;
}

const HUB: Place = { route: 'hub', timeline: 'Hub' };
const LOGIC: Place = { route: 'logic', timeline: 'Logic' };
const ENGINE_REACH: Place = { route: 'engine-reach', timeline: 'Engine Reach' };

/** The chapters in menu order, with the hub card of each. */
const CHAPTERS = [
  { route: 'timeline-and-time', timeline: 'Timeline & Time', card: '#card-ch1' },
  { route: 'actions', timeline: 'Actions', card: '#card-ch2' },
  { ...LOGIC, card: '#card-ch3' },
  { route: 'power-tools', timeline: 'Timeline Power Tools', card: '#card-ch4' },
  { route: 'files-and-imports', timeline: 'Files & Imports', card: '#card-chf' },
  { ...ENGINE_REACH, card: '#card-ch5' },
  { route: 'the-editor', timeline: 'The Editor', card: '#card-ch6' },
  { route: 'the-command-line', timeline: 'The Command Line', card: '#card-chc' },
];

const WAIT = { timeout: 5000, interval: 10 };

interface Page {
  readonly window: Window & typeof globalThis;
  readonly engine: IEligiusEngine;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('the bundled tour (spec 061 phase 4)', () => {
  let dir: string;
  let bundle: string;
  let html: string;
  /** Start of the deep link beat, in seconds */
  let deepLinkBeat: number;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-tour-bundle-'));
    const { outputDir } = await Effect.runPromise(
      createBundle(MAIN, { outputDir: path.join(dir, 'out'), force: true })
    );
    bundle = fs.readFileSync(path.join(outputDir, 'bundle.js'), 'utf-8');
    // The page without its script tag: every case evaluates the bundle itself
    html = fs
      .readFileSync(path.join(outputDir, 'index.html'), 'utf-8')
      .replace(/<script[\s\S]*?<\/script>/g, '');

    const { config } = await compileFile(MAIN);
    const reveals = config.timelines
      .filter(timeline => timeline.uri === ENGINE_REACH.timeline)
      .flatMap(timeline => timeline.timelineActions)
      .filter(action => JSON.stringify(action.startOperations).includes('#c5-fx-deeplink'));
    expect(reveals).toHaveLength(1);
    deepLinkBeat = reveals[0].duration.start;
  }, 120_000);

  afterAll(() => {
    if (dir !== undefined) fs.rmSync(dir, { recursive: true, force: true });
  });

  /**
   * Opens the tour at `http://localhost/<hash>`, runs `body` once `ready` resolves, checks that
   * the page reported no error, and cleans up.
   */
  async function open(hash: string, body: (page: Page) => Promise<void>) {
    const errors: string[] = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
    virtualConsole.on('jsdomError', error => errors.push(error.message));
    const dom = new JSDOM(html, {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: `http://localhost/${hash}`,
      virtualConsole,
    });
    const window = dom.window as unknown as Window & typeof globalThis;
    let engine: IEligiusEngine | undefined;
    try {
      // jsdom fires its own DOMContentLoaded after construction; evaluated before it, the bundle
      // would start two engines
      await vi.waitFor(() => expect(window.document.readyState).toBe('complete'), WAIT);
      stubMissingBrowserApis(window);
      // The tour attaches a CanvasController in `init`: without a 2D context `ready` rejects
      installCanvasContexts(window);
      dom.window.eval(bundle);
      window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
      engine = await (
        window as unknown as { EligiusBundled: { readonly ready: Promise<IEligiusEngine> } }
      ).EligiusBundled.ready;
      await body({ window, engine });
      expect(errors).toEqual([]);
    } finally {
      await engine?.destroy();
      dom.window.close();
    }
  }

  /** Polls for the route, the timeline and the hash; the rest is read in the same tick. */
  const arriveAt = ({ window, engine }: Page, { route, timeline }: Place) =>
    vi.waitFor(() => {
      expect(engine.currentRoute?.name).toBe(route);
      expect(engine.currentTimelineUri).toBe(timeline);
      expect(window.location.hash).toBe(`#/${route}`);
      return { position: engine.position, playState: engine.playState };
    }, WAIT);

  /** The chapter was reached at its start and plays: a second reading 300 ms later is further on. */
  async function expectPlaysFromStart(page: Page, place: Place) {
    const first = await arriveAt(page, place);
    expect(first.playState).toBe('playing');
    expect(first.position).toBeLessThanOrEqual(0.25);
    await sleep(300);
    expect(page.engine.currentTimelineUri).toBe(place.timeline);
    expect(page.engine.position).toBeGreaterThan(first.position);
  }

  function click({ window }: Page, selector: string) {
    const element = window.document.querySelector<HTMLElement>(selector);
    expect(element, selector).not.toBeNull();
    element?.click();
  }

  /**
   * Clicks a card of the ended hub. The hub has no events, so it ends at once: only then does the
   * click show that the menu asks for playback. The menu gives a card its role when it attaches.
   */
  async function clickCard(page: Page, card: string) {
    await arriveAt(page, HUB);
    await vi.waitFor(() => {
      expect(page.engine.playState).not.toBe('playing');
      expect(page.window.document.querySelector(card)?.getAttribute('role')).toBe('link');
    }, WAIT);
    click(page, card);
  }

  it.each(CHAPTERS)('the address #/$route plays $timeline', async chapter => {
    await open(`#/${chapter.route}`, page => expectPlaysFromStart(page, chapter));
  });

  it.each(CHAPTERS)('the card $card plays $timeline', async chapter => {
    await open('', async page => {
      await clickCard(page, chapter.card);
      await expectPlaysFromStart(page, chapter);
    });
  });

  it('Back and Forward', async () => {
    await open('', async page => {
      const { history } = page.window;
      await arriveAt(page, HUB);
      const start = history.length;

      await clickCard(page, '#card-ch1');
      // Playing for 300 ms: the chapter's listeners are attached
      await expectPlaysFromStart(page, CHAPTERS[0]);
      expect(history.length).toBe(start + 1);

      click(page, '#c1-to-hub');
      await arriveAt(page, HUB);
      expect(history.length).toBe(start + 2);

      // Following the URL keeps the play state, so only the place is compared
      history.back();
      await arriveAt(page, CHAPTERS[0]);
      history.forward();
      await arriveAt(page, HUB);
      expect(history.length).toBe(start + 2);
    });
  });

  it('the link in Engine Reach', async () => {
    await open(`#/${ENGINE_REACH.route}`, async page => {
      await arriveAt(page, ENGINE_REACH);
      await page.engine.seek(deepLinkBeat + 1);
      await vi.waitFor(
        () =>
          expect(page.window.document.querySelector('#c5-fx-deeplink')?.classList).toContain(
            'active'
          ),
        WAIT
      );

      click(page, 'a[href="#/logic"]');
      await arriveAt(page, LOGIC);

      page.window.history.back();
      await arriveAt(page, ENGINE_REACH);
    });
  });

  it('2 s of playback in a chapter add no history entry', async () => {
    await open(`#/${LOGIC.route}`, async page => {
      const { position } = await arriveAt(page, LOGIC);
      const { history } = page.window;
      const start = history.length;

      await sleep(2000);
      expect(page.engine.position).toBeGreaterThan(position + 1);
      expect(history.length).toBe(start);
      await arriveAt(page, LOGIC);
    });
  });
});
