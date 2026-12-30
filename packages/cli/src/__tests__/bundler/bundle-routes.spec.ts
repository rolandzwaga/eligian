/**
 * Spec 061 phase 3 (FR-004, FR-005; SC-001, SC-002, SC-003): a built bundle with routes follows
 * and writes the URL. Each program is bundled once with `createBundle`; every case evaluates the
 * bundle in a jsdom window of its own, opened at the hash under test.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import type { IEligiusEngine } from 'eligius';
import { JSDOM, VirtualConsole } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createBundle } from '../../bundler/index.js';
import { stubMissingBrowserApis } from '../../smoke/dom-environment.js';

const LAYOUT = `<div id="stage">
  <button id="to-a"></button><button id="to-b"></button><button id="to-c"></button>
  <button id="to-next"></button><div id="menu"></div><div id="box"></div>
</div>`;

const STYLES = `#stage {}
#to-a {}
#to-b {}
#to-c {}
#to-next {}
#menu {}
#box {}
.on {}
.main-ready {}
.other-ready {}
`;

const HEADER = `styles "./styles.css"
layout "./layout.html"
`;

// The `*-ready` class is added after the listeners of its timeline are attached and removed
// with them, so a click never comes before its listener.
const TWO_TIMELINES = `${HEADER}
timeline "Main" in "#stage" using raf {
  route "a" at 0s
  route "b" at 3s
  on enter [
    on click "#to-a" navigate to route "a"
    on click "#to-b" navigate to route "b"
    on click "#to-c" navigate to route "c"
    with "#stage" { addClass("main-ready") }
  ]
  on leave [
    with "#stage" { removeClass("main-ready") }
    with "#to-a" { removeControllerFromElement("DOMEventListenerController") }
    with "#to-b" { removeControllerFromElement("DOMEventListenerController") }
    with "#to-c" { removeControllerFromElement("DOMEventListenerController") }
  ]
  at 0s..8s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}

timeline "Other" in "#stage" using raf {
  route "c" at 2s
  on enter [
    on click "#to-a" navigate to route "a"
    on click "#to-b" navigate to route "b"
    with "#stage" { addClass("other-ready") }
  ]
  on leave [
    with "#stage" { removeClass("other-ready") }
    with "#to-a" { removeControllerFromElement("DOMEventListenerController") }
    with "#to-b" { removeControllerFromElement("DOMEventListenerController") }
  ]
  at 0s..6s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}
`;

const LATE_HOME = `${HEADER}
timeline "Main" in "#stage" using raf {
  route "home" at 3s
  route "next" at 5s
  on enter [
    on click "#to-next" navigate to route "next"
    with "#stage" { addClass("main-ready") }
  ]
  on leave [
    with "#stage" { removeClass("main-ready") }
    with "#to-next" { removeControllerFromElement("DOMEventListenerController") }
  ]
  at 0s..8s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}
`;

const TRANSLATED_MENU = `languages {
  * "en-US" "English"
}
${HEADER}locales "./locales.json"

timeline "Main" in "#stage" using raf {
  route "a" at 0s label key "menu.a"
  on enter [ selectElement("#menu") addController("NavigationController") ]
  on leave [ with "#menu" { removeControllerFromElement("NavigationController") } ]
  at 0s..8s [ selectElement("#box") addClass("on") ] [ selectElement("#box") removeClass("on") ]
}
`;

const WAIT = { timeout: 5000, interval: 10 };
// Under the 3s at which the first route after 0s lies: a presentation that ignored the URL and
// played from 0s must not get there by playback
const ARRIVAL = { timeout: 2500, interval: 10 };

interface Built {
  readonly bundle: string;
  readonly html: string;
}

interface Page {
  readonly window: Window & typeof globalThis;
  readonly engine: IEligiusEngine;
  readonly errors: string[];
  readonly warnings: string[];
}

interface Place {
  readonly timeline: string;
  readonly route: string | undefined;
  readonly position: number;
  readonly hash: string;
}

const A: Place = { timeline: 'Main', route: 'a', position: 0, hash: '#/a' };
const B: Place = { timeline: 'Main', route: 'b', position: 3, hash: '#/b' };
const C: Place = { timeline: 'Other', route: 'c', position: 2, hash: '#/c' };

const dirs: string[] = [];

async function build(program: string): Promise<Built> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-bundle-routes-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, 'layout.html'), LAYOUT);
  fs.writeFileSync(path.join(dir, 'styles.css'), STYLES);
  fs.writeFileSync(
    path.join(dir, 'locales.json'),
    JSON.stringify({ 'en-US': { menu: { a: 'The beginning' } } })
  );
  fs.writeFileSync(path.join(dir, 'main.eligian'), program);
  const { outputDir } = await Effect.runPromise(
    createBundle(path.join(dir, 'main.eligian'), { outputDir: path.join(dir, 'out'), force: true })
  );
  return {
    bundle: fs.readFileSync(path.join(outputDir, 'bundle.js'), 'utf-8'),
    html: fs.readFileSync(path.join(outputDir, 'index.html'), 'utf-8'),
  };
}

/** Opens the bundle at `http://localhost/<hash>`, runs `body` once `ready` resolves, and cleans up. */
async function open(built: Built, hash: string, body: (page: Page) => Promise<void>) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('error', (...args: unknown[]) => errors.push(args.map(String).join(' ')));
  virtualConsole.on('warn', (...args: unknown[]) => warnings.push(args.map(String).join(' ')));
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  // The page without its script tag: the bundle is evaluated below
  const dom = new JSDOM(built.html.replace(/<script[\s\S]*?<\/script>/g, ''), {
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
    dom.window.eval(built.bundle);
    window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
    engine = await (
      window as unknown as { EligiusBundled: { readonly ready: Promise<IEligiusEngine> } }
    ).EligiusBundled.ready;
    await body({ window, engine, errors, warnings });
  } finally {
    await engine?.destroy();
    dom.window.close();
  }
}

/** SC-001: polls for the route and the timeline, then reads the rest in the same tick. */
async function expectAt({ window, engine }: Page, place: Place) {
  const reading = await vi.waitFor(() => {
    expect(engine.currentRoute?.name).toBe(place.route);
    expect(engine.currentTimelineUri).toBe(place.timeline);
    return {
      position: engine.position,
      playState: engine.playState,
      hash: window.location.hash,
    };
  }, ARRIVAL);
  expect(reading).toMatchObject({ playState: 'playing', hash: place.hash });
  expect(Math.abs(reading.position - place.position)).toBeLessThanOrEqual(0.25);
}

/** Clicks a button once the listeners of the current timeline are attached. */
async function click({ window, engine }: Page, selector: string) {
  await vi.waitFor(
    () =>
      expect(window.document.querySelector('#stage')?.classList).toContain(
        `${engine.currentTimelineUri.toLowerCase()}-ready`
      ),
    WAIT
  );
  const button = window.document.querySelector<HTMLElement>(selector);
  expect(button).not.toBeNull();
  button?.click();
}

describe('a bundle with routes (spec 061 phase 3)', () => {
  let twoTimelines: Built;
  let lateHome: Built;
  let translatedMenu: Built;

  beforeAll(async () => {
    twoTimelines = await build(TWO_TIMELINES);
    lateHome = await build(LATE_HOME);
    translatedMenu = await build(TRANSLATED_MENU);
  }, 120000);

  afterAll(() => {
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('a deep link', () => {
    it.each([
      ['no hash', '', A],
      ['a route of the first timeline', '#/b', B],
      ['a route of another timeline', '#/c', C],
    ])('%s', async (_name, hash, place) => {
      await open(twoTimelines, hash, async page => {
        await expectAt(page, place);
        expect(page.errors).toEqual([]);
        expect(page.warnings).toEqual([]);
      });
    });

    it('no hash and a home route that is not at 0s: starts at 0s and leaves the URL alone', async () => {
      await open(lateHome, '', async page => {
        await expectAt(page, { timeline: 'Main', route: undefined, position: 0, hash: '' });
        expect(page.errors).toEqual([]);
      });
    });

    it('an unknown route: one warning, and the home route', async () => {
      await open(lateHome, '#/zz', async page => {
        await expectAt(page, { timeline: 'Main', route: 'home', position: 3, hash: '#/home' });
        expect(page.warnings).toHaveLength(1);
        expect(page.warnings[0]).toContain("unknown route 'zz'");
        expect(page.errors).toEqual([]);
      });
    });

    it('plays on from the route', async () => {
      await open(twoTimelines, '#/b', async page => {
        await expectAt(page, B);
        const first = page.engine.position;
        await new Promise(resolve => setTimeout(resolve, 300));
        expect(page.engine.currentTimelineUri).toBe('Main');
        expect(page.engine.position).toBeGreaterThan(first);
      });
    });
  });

  describe('the history', () => {
    it('one entry per click to another route', async () => {
      await open(twoTimelines, '', async page => {
        await expectAt(page, A);
        const { history } = page.window;
        const start = history.length;

        await click(page, '#to-b');
        await expectAt(page, B);
        expect(history.length).toBe(start + 1);

        await click(page, '#to-c');
        await expectAt(page, C);
        expect(history.length).toBe(start + 2);

        await click(page, '#to-a');
        await expectAt(page, A);
        expect(history.length).toBe(start + 3);
      });
    });

    it('no entry for a seek or for playback across a route boundary', async () => {
      await open(twoTimelines, '', async page => {
        await expectAt(page, A);
        const { history, location } = page.window;
        const start = history.length;

        await page.engine.seek(2.8);
        expect(page.engine.currentRoute?.name).toBe('a');
        expect(history.length).toBe(start);

        // A replace may be written up to 250 ms after the route changed
        await vi.waitFor(() => {
          expect(page.engine.currentRoute?.name).toBe('b');
          expect(location.hash).toBe('#/b');
        }, WAIT);
        expect(page.engine.position).toBeGreaterThanOrEqual(3);
        expect(history.length).toBe(start);

        // ... and a seek into another route
        await page.engine.seek(1);
        await vi.waitFor(() => expect(location.hash).toBe('#/a'), WAIT);
        expect(history.length).toBe(start);
      });
    });

    it('Back and Forward go to the routes of the clicks', async () => {
      await open(twoTimelines, '', async page => {
        await expectAt(page, A);
        await click(page, '#to-b');
        await expectAt(page, B);
        await click(page, '#to-c');
        await expectAt(page, C);

        page.window.history.back();
        await expectAt(page, B);
        page.window.history.back();
        await expectAt(page, A);
        page.window.history.forward();
        await expectAt(page, B);
        page.window.history.forward();
        await expectAt(page, C);
        expect(page.errors).toEqual([]);
      });
    });

    it('Back to the entry without a hash goes to the home route', async () => {
      await open(lateHome, '', async page => {
        await click(page, '#to-next');
        await expectAt(page, { timeline: 'Main', route: 'next', position: 5, hash: '#/next' });

        page.window.history.back();
        await expectAt(page, { timeline: 'Main', route: 'home', position: 3, hash: '' });
      });
    });
  });

  it('the page has the language of the program', async () => {
    const dutch = await build(`languages { "nl-NL" "Nederlands" }\n${TWO_TIMELINES}`);
    expect(dutch.html).toContain('<html lang="nl-NL">');
    expect(twoTimelines.html).toContain('<html lang="en-US">');
  });

  describe('a translated route menu', () => {
    it('shows the translation of the label key', async () => {
      await open(translatedMenu, '', async ({ window, errors }) => {
        await vi.waitFor(
          () => expect(window.document.querySelector('#menu a')?.textContent).toBe('The beginning'),
          WAIT
        );
        expect(errors).toEqual([]);
      });
    });
  });
});
