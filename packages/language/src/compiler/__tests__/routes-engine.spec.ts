// @vitest-environment jsdom
// jsdom: the compiled configuration runs on the real Eligius engine.
/**
 * Spec 061 phase 2 (FR-027, SC-006): on the real engine with `routeHistory`, a
 * `navigate to route` click adds a history entry, seeks and playback replace the
 * current one, and Back returns to the route the user was on before.
 *
 * One engine only in this file: one engine per window owns the URL.
 */
import { Effect } from 'effect';
import { EligiusResourceImporter, EngineFactory, type IEngineConfiguration } from 'eligius';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { expect, test, vi } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { emitJSON, optimize, transformAST, typeCheck } from '../pipeline.js';

const WAIT = { timeout: 3000 };

// jsdom counts frame times from the creation of its window, `performance.now()`
// counts from the start of the worker. The engine measures playback as frame time
// minus `performance.now()`, so on a loaded machine playback would begin seconds
// behind. As in a browser, both must be on one clock.
const nextFrame = window.requestAnimationFrame.bind(window);
vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
  nextFrame(() => callback(performance.now()))
);

// `ready` is added after the listeners of the timeline are attached and removed
// with them, so a click never comes before its listener.
const SOURCE = `
  timeline "Main" in "#stage" using raf {
    route "a" at 0s
    route "b" at 2s
    on enter [
      on click "#to-b" navigate to route "b"
      on click "#to-c" navigate to route "c"
      with "#stage" { addClass("main-ready") }
    ]
    on leave [
      with "#stage" { removeClass("main-ready") }
      with "#to-b" { removeControllerFromElement("DOMEventListenerController") }
      with "#to-c" { removeControllerFromElement("DOMEventListenerController") }
    ]
    at 0s..4s [ selectElement("#stage") ] []
  }
  timeline "Other" in "#stage" using raf {
    route "c" at 0s
    on enter [
      on click "#to-a" navigate to route "a"
      with "#stage" { addClass("other-ready") }
    ]
    on leave [
      with "#stage" { removeClass("other-ready") }
      with "#to-a" { removeControllerFromElement("DOMEventListenerController") }
    ]
    at 0s..4s [ selectElement("#stage") ] []
  }`;

async function compileRunnable(): Promise<IEngineConfiguration> {
  const parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);
  const doc = await parse(SOURCE);
  expect(doc.parseResult.parserErrors).toEqual([]);
  const config = await Effect.runPromise(
    transformAST(doc.parseResult.value).pipe(
      Effect.flatMap(typeCheck),
      Effect.flatMap(optimize),
      Effect.flatMap(emitJSON)
    )
  );
  return {
    ...config,
    containerSelector: '#app',
    layoutTemplate:
      '<div id="stage"><button id="to-b"></button><button id="to-c"></button><button id="to-a"></button></div>',
  } as unknown as IEngineConfiguration;
}

const click = (id: string) => {
  const element = document.getElementById(id);
  expect(element).not.toBeNull();
  element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

const listenersReady = (timeline: 'main' | 'other') =>
  vi.waitFor(
    () => expect(document.getElementById('stage')?.classList).toContain(`${timeline}-ready`),
    WAIT
  );

test('navigate to route pushes history; seeks and playback replace; Back returns', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  const { engine } = new EngineFactory(new EligiusResourceImporter(), window, {
    routeHistory: true,
  }).createEngine(await compileRunnable());

  /** Waits for the route and its hash (a replace may be written up to 250 ms later). */
  const arrivedAt = (timelineUri: string, route: string) =>
    vi.waitFor(() => {
      expect(engine.currentTimelineUri).toBe(timelineUri);
      expect(engine.currentRoute?.name).toBe(route);
      expect(location.hash).toBe(`#/${route}`);
    }, WAIT);

  try {
    await engine.init();
    // init() of a stopped engine does not run the timeline actions at 0: a seek
    // does, and so attaches the listeners without starting playback
    await engine.seek(0);
    await listenersReady('main');
    await arrivedAt('Main', 'a');
    const h0 = history.length;

    // 1. A click to another route pushes one entry
    click('to-b');
    await arrivedAt('Main', 'b');
    expect(history.length).toBe(h0 + 1);

    // ... a click to the current route rewinds to its start and pushes none
    const seekCompleted = vi.fn();
    engine.on('seekComplete', seekCompleted);
    click('to-b');
    await vi.waitFor(() => expect(seekCompleted).toHaveBeenCalled(), WAIT);
    await arrivedAt('Main', 'b');
    expect(history.length).toBe(h0 + 1);

    click('to-c');
    await arrivedAt('Other', 'c');
    expect(history.length).toBe(h0 + 2);

    await listenersReady('other');
    click('to-a');
    await arrivedAt('Main', 'a');
    expect(history.length).toBe(h0 + 3);

    // 2. From here on nothing may add an entry
    const h1 = history.length;

    // 3. A seek into another route replaces the entry
    await engine.seek(2.5);
    expect(engine.currentRoute?.name).toBe('b');
    await arrivedAt('Main', 'b');
    expect(history.length).toBe(h1);

    // 4. ... also backwards, to 0.2s before the boundary of b
    await engine.seek(1.8);
    expect(engine.currentRoute?.name).toBe('a');
    await arrivedAt('Main', 'a');
    expect(history.length).toBe(h1);

    // 5. Playback across the boundary at 2s replaces it too
    await engine.start();
    await vi.waitFor(() => expect(engine.currentRoute?.name).toBe('b'), WAIT);
    await arrivedAt('Main', 'b');
    expect(history.length).toBe(h1);
    engine.pause();

    // 6. Back returns to the route before the last click
    history.back();
    await arrivedAt('Other', 'c');
  } finally {
    await engine.destroy();
  }
}, 30_000);
