/**
 * media/preview.ts message handling (2026-10-22 audit, low findings):
 *
 * - #64 After a compile error the previous engine kept running (audio/video kept
 *   playing behind the error view) and the playback controls stayed visible.
 * - #60 showError injected compiler text with innerHTML.
 * - #52 css-reload was a no-op for a stylesheet that was not injected yet.
 *
 * Runs the real webview script against the real preview.html template, with
 * Eligius and the media libraries mocked.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({
  posted: [] as Array<{ type: string; payload?: any }>,
  destroyCalls: 0,
  initCalls: 0,
  /** When set, the fake engine's init() rejects with it */
  initError: undefined as unknown,
  /** When set, the factory result's destroy() rejects with it */
  destroyError: undefined as unknown,
  broadcasts: [] as Array<[string, unknown[]]>,
  /** Calls on the current fake engine: ['seek', 3], ['switchTimeline', 'b', 0], ['start'] */
  engineCalls: [] as unknown[][],
  /** Listeners on the current fake engine, by event name */
  engineListeners: new Map<string, (...args: any[]) => void>(),
  /** State of the next fake engine */
  engineState: { duration: 60, currentTimelineUri: 'intro', position: 0 },
  /** The registrations each EligiusResourceImporter was constructed with */
  registrations: [] as unknown[],
  /** The arguments each EngineFactory was constructed with */
  factoryArgs: [] as unknown[][],
}));

vi.mock('eligius', () => {
  class Eventbus {
    on(): () => void {
      return () => {};
    }
    broadcast(name: string, args: unknown[]): void {
      h.broadcasts.push([name, args]);
    }
    registerEventlistener(): () => void {
      return () => {};
    }
  }
  class EngineFactory {
    constructor(...args: unknown[]) {
      h.factoryArgs.push(args);
    }
    createEngine() {
      return {
        engine: {
          playState: 'stopped',
          ...h.engineState,
          init: async () => {
            h.initCalls++;
            if (h.initError !== undefined) throw h.initError;
          },
          on(event: string, handler: (...args: any[]) => void) {
            h.engineListeners.set(event, handler);
            return () => h.engineListeners.delete(event);
          },
          async seek(position: number) {
            h.engineCalls.push(['seek', position]);
            return position;
          },
          async switchTimeline(uri: string, position?: number) {
            h.engineCalls.push(['switchTimeline', uri, position]);
          },
          async start() {
            h.engineCalls.push(['start']);
          },
        },
        destroy: async () => {
          h.destroyCalls++;
          if (h.destroyError !== undefined) throw h.destroyError;
        },
      };
    }
  }
  class EligiusResourceImporter {
    constructor(registrations: unknown) {
      h.registrations.push(registrations);
    }
  }
  return { Eventbus, EngineFactory, EligiusResourceImporter };
});
vi.mock('jquery', () => ({ default: () => {} }));
vi.mock('lottie-web', () => ({ default: {} }));

const templatePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../src/extension/preview/templates/preview.html'
);

function loadTemplateBody(): void {
  const html = fs.readFileSync(templatePath, 'utf-8');
  const body = /<body>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '';
  // Template markup only (no script tag): the script under test is imported below
  document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, '');
}

function send(message: { type: string; payload?: unknown }): void {
  window.dispatchEvent(new MessageEvent('message', { data: message }));
}

/** Initializes an engine, and waits until the preview reports how that went. */
async function initializeWith(config: unknown): Promise<void> {
  const reports = () => h.posted.filter(m => m.type === 'initialized').length;
  const before = reports();
  send({ type: 'initialize', payload: { config } });
  await vi.waitFor(() => expect(reports()).toBe(before + 1));
}

const byId = (id: string): HTMLElement => document.getElementById(`eligian-preview-${id}`)!;

beforeAll(async () => {
  (globalThis as any).acquireVsCodeApi = () => ({
    postMessage: (message: { type: string }) => h.posted.push(message),
    getState: () => undefined,
    setState: () => {},
  });
  loadTemplateBody();
  await import('../preview.js');
});

beforeEach(() => {
  loadTemplateBody();
  document.head.querySelectorAll('style[data-css-id]').forEach(tag => {
    tag.remove();
  });
  h.posted.length = 0;
  h.broadcasts.length = 0;
  h.engineCalls.length = 0;
  h.registrations.length = 0;
  h.factoryArgs.length = 0;
  h.initError = undefined;
  h.destroyError = undefined;
});

describe('preview.ts showError (#64, #60)', () => {
  test('destroys the running engine and hides the playback controls', async () => {
    send({ type: 'initialize', payload: { config: { id: 'cfg' } } });
    await vi.waitFor(() =>
      expect(h.posted.some(m => m.type === 'initialized' && m.payload.success)).toBe(true)
    );
    expect(byId('controls').style.display).toBe('block');
    const destroysBefore = h.destroyCalls;

    send({
      type: 'showError',
      payload: { errors: [{ message: 'Unexpected token', severity: 'error' }], sourceFile: 's' },
    });

    await vi.waitFor(() => expect(h.destroyCalls).toBe(destroysBefore + 1));
    expect(h.posted.some(m => m.type === 'destroyed')).toBe(true);
    expect(byId('controls').style.display).toBe('none');
    expect(byId('error-container').style.display).toBe('block');
    expect(document.getElementById('eligius-container')!.style.display).toBe('none');
  });

  test('shows compiler text as text, not markup', async () => {
    send({
      type: 'showError',
      payload: {
        errors: [{ message: 'bad "./<b>x.html"<img src=https://x/y.png>', severity: 'error' }],
        sourceFile: '<i>story</i>.eligian',
      },
    });

    const list = byId('error-list');
    await vi.waitFor(() => expect(list.querySelector('.error-message')).not.toBeNull());
    expect(list.querySelector('b, img')).toBeNull();
    expect(list.querySelector('.error-message')?.textContent).toBe(
      'bad "./<b>x.html"<img src=https://x/y.png>'
    );
    expect(document.querySelector('#eligian-preview-error-container h2')?.textContent).toBe(
      'Compilation Errors in <i>story</i>.eligian'
    );
  });

  test('a later successful initialize shows the controls again', async () => {
    send({ type: 'showError', payload: { errors: [{ message: 'x' }] } });
    await vi.waitFor(() => expect(byId('controls').style.display).toBe('none'));
    const initsBefore = h.initCalls;

    send({ type: 'updateConfig', payload: { config: { id: 'fixed' } } });
    send({ type: 'initialize', payload: { config: { id: 'fixed' } } });

    await vi.waitFor(() => expect(h.initCalls).toBe(initsBefore + 1));
    await vi.waitFor(() => expect(byId('controls').style.display).toBe('block'));
    expect(byId('error-container').style.display).toBe('none');
  });
});

describe('preview.ts routes', () => {
  test('the preview never syncs the URL (spec 061 FR-020)', async () => {
    const inits = h.initCalls;
    send({
      type: 'initialize',
      payload: {
        config: {
          id: 'cfg',
          timelines: [{ uri: 'intro' }],
          routes: [{ name: 'home', timelineUri: 'intro', position: 0 }],
        },
      },
    });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));

    expect(h.factoryArgs).toHaveLength(1);
    const options = h.factoryArgs[0][2];
    expect(options).toHaveProperty('eventbus');
    expect(options).not.toHaveProperty('routeHistory');
  });
});

describe('preview.ts CSS messages (#52)', () => {
  const injectedIds = () =>
    Array.from(document.head.querySelectorAll('style[data-css-id]')).map(tag =>
      tag.getAttribute('data-css-id')
    );

  test('css-load follows load order and css-reload creates a missing stylesheet', () => {
    send({ type: 'css-load', payload: { cssId: 'a', content: '.a{}', loadOrder: 0 } });
    send({ type: 'css-load', payload: { cssId: 'b', content: '.b{}', loadOrder: 1 } });
    send({ type: 'css-load', payload: { cssId: 'b', content: '.b{}', loadOrder: 0 } });
    send({ type: 'css-load', payload: { cssId: 'a', content: '.a{}', loadOrder: 1 } });
    expect(injectedIds()).toEqual(['b', 'a']);

    send({ type: 'css-reload', payload: { cssId: 'c', content: '.c{}' } });
    expect(injectedIds()).toEqual(['b', 'a', 'c']);

    send({ type: 'css-remove', payload: { cssId: 'b' } });
    expect(injectedIds()).toEqual(['a', 'c']);
  });
});

describe('preview.ts scrubber, timeline and language pickers (audit idea #5)', () => {
  const config = {
    id: 'cfg',
    language: 'en-US',
    availableLanguages: [
      { id: '1', languageCode: 'en-US', label: 'English' },
      { id: '2', languageCode: 'nl-NL', label: 'Nederlands' },
    ],
    timelines: [
      { uri: 'intro', duration: 60 },
      { uri: 'outro', duration: 30 },
    ],
  };

  async function initialize(): Promise<void> {
    const inits = h.initCalls;
    send({ type: 'initialize', payload: { config } });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));
    await vi.waitFor(() =>
      expect(h.posted.some(m => m.type === 'initialized' && m.payload.success)).toBe(true)
    );
  }

  test('fills the pickers and the scrubber from the configuration', async () => {
    await initialize();

    const timelines = byId('timeline-select') as HTMLSelectElement;
    expect(Array.from(timelines.options).map(o => o.value)).toEqual(['intro', 'outro']);
    expect(timelines.value).toBe('intro');
    const languages = byId('language-select') as HTMLSelectElement;
    expect(Array.from(languages.options).map(o => o.textContent)).toEqual([
      'English (en-US)',
      'Nederlands (nl-NL)',
    ]);
    expect((byId('scrubber') as HTMLInputElement).max).toBe('60');
    expect(byId('time-readout').textContent).toBe('0.0s / 1:00.0');

    h.engineListeners.get('time')?.(12.34);
    expect(byId('time-readout').textContent).toBe('12.3s / 1:00.0');
  });

  test('a previewAt sent before the engine exists is applied once it is initialized', async () => {
    send({ type: 'destroy' });
    await vi.waitFor(() => expect(h.posted.some(m => m.type === 'destroyed')).toBe(true));

    send({ type: 'previewAt', payload: { timelineUri: 'outro', position: 45 } });
    expect(h.engineCalls).toEqual([]);
    await initialize();

    // Clamped to the compiled duration of 'outro', then played
    await vi.waitFor(() =>
      expect(h.engineCalls).toEqual([['switchTimeline', 'outro', 30], ['start']])
    );
  });

  test('previewAt on a running engine seeks and plays', async () => {
    await initialize();
    h.engineCalls.length = 0;

    send({ type: 'previewAt', payload: { timelineUri: 'intro', position: 22 } });

    await vi.waitFor(() => expect(h.engineCalls).toEqual([['seek', 22], ['start']]));
  });

  test('picking a language broadcasts language-change', async () => {
    await initialize();

    const languages = byId('language-select') as HTMLSelectElement;
    languages.value = 'nl-NL';
    languages.dispatchEvent(new Event('change', { bubbles: true }));

    expect(h.broadcasts).toContainEqual(['language-change', ['nl-NL']]);
  });
});

describe('preview.ts controls: scrubbing and switching timelines (audit idea #5)', () => {
  test('releasing the scrubber seeks, picking a timeline switches to its start', async () => {
    const inits = h.initCalls;
    send({
      type: 'initialize',
      payload: { config: { id: 'c', timelines: [{ uri: 'intro' }, { uri: 'outro' }] } },
    });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));
    await vi.waitFor(() => expect(byId('timeline-select').childElementCount).toBe(2));
    h.engineCalls.length = 0;

    const scrubber = byId('scrubber') as HTMLInputElement;
    scrubber.value = '7.5';
    scrubber.dispatchEvent(new Event('input', { bubbles: true }));
    expect(byId('time-readout').textContent).toBe('7.5s / 1:00.0');
    scrubber.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(h.engineCalls).toEqual([['seek', 7.5]]));

    const timelines = byId('timeline-select') as HTMLSelectElement;
    timelines.value = 'outro';
    timelines.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() =>
      expect(h.engineCalls).toEqual([
        ['seek', 7.5],
        ['switchTimeline', 'outro', 0],
      ])
    );
  });
});

describe('preview.ts runtime errors and the playhead (audit idea #14)', () => {
  test('forwards engine errors with the failing action and operation, and the playhead', async () => {
    const inits = h.initCalls;
    send({ type: 'initialize', payload: { config: { id: 'c', timelines: [{ uri: 'intro' }] } } });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));
    await vi.waitFor(() => expect(h.engineListeners.has('error')).toBe(true));
    h.posted.length = 0;

    h.engineListeners.get('error')?.({
      message: "Error in action start 'beat': boom",
      actionId: 'a1',
      actionName: 'beat',
      phase: 'start',
      operationSystemName: 'addClass',
      operationIndex: 2,
    });
    h.engineListeners.get('seekComplete')?.(4, 60);

    expect(h.posted).toContainEqual({
      type: 'runtimeError',
      payload: {
        message: "Error in action start 'beat': boom",
        actionId: 'a1',
        actionName: 'beat',
        phase: 'start',
        operationSystemName: 'addClass',
        operationIndex: 2,
        timelineUri: 'intro',
        position: 0,
      },
    });
    expect(h.posted).toContainEqual({
      type: 'playhead',
      payload: { timelineUri: 'intro', position: 4 },
    });
    expect(byId('playhead-status').textContent).toContain(
      "Runtime error: Error in action start 'beat': boom"
    );

    // Eligius 4.2+: the operation path, as plain entries
    h.posted.length = 0;
    h.engineListeners.get('error')?.({
      message: 'nested',
      actionId: 'a1',
      phase: 'start',
      operationSystemName: 'addClass',
      operationIndex: 0,
      operationPath: Object.freeze([
        Object.freeze({ systemName: 'startAction', index: 3 }),
        Object.freeze({ systemName: 'addClass', index: 0 }),
      ]),
    });
    expect(h.posted).toContainEqual({
      type: 'runtimeError',
      payload: expect.objectContaining({
        operationPath: [
          { systemName: 'startAction', index: 3 },
          { systemName: 'addClass', index: 0 },
        ],
      }),
    });
    expect(byId('playhead-status').textContent).toContain('Runtime error: nested');
  });
});

describe('preview.ts exact playhead on pause and timelineComplete (spec 060 FR-021)', () => {
  const playheads = () => h.posted.filter(m => m.type === 'playhead');
  const fire = (event: string, ...args: unknown[]) => h.engineListeners.get(event)?.(...args);

  async function initialize(position: number): Promise<void> {
    h.engineState.position = position;
    const inits = h.initCalls;
    send({ type: 'initialize', payload: { config: { id: 'c', timelines: [{ uri: 'intro' }] } } });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));
    await vi.waitFor(() =>
      expect(h.posted.some(m => m.type === 'initialized' && m.payload.success)).toBe(true)
    );
  }

  afterEach(() => {
    h.engineState.position = 0;
  });

  test('pause posts the exact position at once', async () => {
    await initialize(3.1234);

    fire('seekComplete', 0);
    const n = playheads().length;
    // Control: right after the seek, the throttled 'time' posts nothing
    fire('time', 3.1234);
    expect(playheads().length).toBe(n);

    fire('pause');
    expect(playheads().length).toBe(n + 1);
    expect(playheads()[n].payload.position).toBe(3.1234);
  });

  test('timelineComplete posts the position at once', async () => {
    await initialize(60);

    fire('seekComplete', 0);
    const n = playheads().length;
    fire('time', 60);
    expect(playheads().length).toBe(n);

    fire('timelineComplete');
    expect(playheads().length).toBe(n + 1);
    expect(playheads()[n].payload.position).toBe(60);
  });
});

describe('preview.ts init failures (spec 060 FR-021)', () => {
  const failure = Object.assign(new Error('boom'), {
    operationSystemName: 'boom',
    operationIndex: 1,
    operationPath: [{ systemName: 'boom', index: 1 }],
  });
  /** The operation context every posted initFailure must carry (SC-016 a, b, c). */
  const failureContext = {
    message: 'boom',
    operationSystemName: 'boom',
    operationIndex: 1,
    operationPath: [{ systemName: 'boom', index: 1 }],
  };
  const config = { id: 'c', timelines: [{ uri: 'intro' }] };
  const ofType = (type: string) => h.posted.filter(m => m.type === type);
  const initializedWith = (success: boolean) =>
    h.posted.some(m => m.type === 'initialized' && m.payload.success === success);

  async function initializeClean(): Promise<void> {
    const inits = h.initCalls;
    send({ type: 'initialize', payload: { config } });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));
    await vi.waitFor(() => expect(initializedWith(true)).toBe(true));
    h.posted.length = 0;
  }

  test('(a) start rejection posts initFailure', async () => {
    h.initError = failure;
    send({ type: 'initialize', payload: { config } });

    await vi.waitFor(() => expect(initializedWith(false)).toBe(true));
    expect(ofType('initFailure')).toHaveLength(1);
    expect(ofType('initFailure')[0].payload).toMatchObject({ phase: 'start', ...failureContext });
    expect(ofType('error')).toEqual([]);
  });

  test('(b) a rejected destroy does not abort the reload', async () => {
    await initializeClean();
    const inits = h.initCalls;

    h.destroyError = failure;
    send({ type: 'initialize', payload: { config } });

    await vi.waitFor(() => expect(initializedWith(true)).toBe(true));
    expect(h.initCalls).toBe(inits + 1);
    expect(ofType('initFailure')).toHaveLength(1);
    expect(ofType('initFailure')[0].payload).toMatchObject({ phase: 'end', ...failureContext });
    expect(ofType('error')).toEqual([]);
  });

  test('(c) a rejected destroy on the destroy command posts initFailure and drops the engine', async () => {
    await initializeClean();

    h.destroyError = failure;
    const destroys = h.destroyCalls;
    send({ type: 'destroy' });

    await vi.waitFor(() => expect(ofType('initFailure')).toHaveLength(1));
    expect(h.destroyCalls).toBe(destroys + 1);
    expect(ofType('initFailure')[0].payload).toMatchObject({ phase: 'end', ...failureContext });
    expect(ofType('error')).toEqual([]);
    expect(ofType('destroyed')).toEqual([]);

    h.destroyError = undefined;
    const inits = h.initCalls;
    send({ type: 'initialize', payload: { config } });
    await vi.waitFor(() => expect(initializedWith(true)).toBe(true));
    expect(h.destroyCalls).toBe(destroys + 1);
    expect(h.initCalls).toBe(inits + 1);
  });
});

describe('preview.ts host renderers (spec 060 phase 3)', () => {
  test('a stub host with renderers reaches EligiusResourceImporter', async () => {
    const inits = h.initCalls;
    send({
      type: 'initialize',
      payload: {
        config: { id: 'cfg' },
        host: {
          path: './host.ts',
          stub: true,
          operations: [],
          controllers: [],
          functions: [],
          renderers: ['Globe'],
          choreographies: [],
          setup: false,
        },
      },
    });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));
    await vi.waitFor(() =>
      expect(h.posted.some(m => m.type === 'initialized' && m.payload.success)).toBe(true)
    );

    const last = h.registrations[h.registrations.length - 1] as {
      renderers?: Record<string, unknown>;
    };
    expect(last.renderers?.Globe).toBeDefined();
  });
});

describe('preview.ts host setup (Eligius 4.7)', () => {
  test('setup gets the engine before init()', async () => {
    const page = globalThis as Record<string, unknown>;
    page.initCalls = () => h.initCalls;
    const inits = h.initCalls;
    const module =
      'export function setup({ engine, eventbus }) { globalThis.setupSeen = [typeof engine.seek, typeof eventbus.on, globalThis.initCalls()]; }';
    send({
      type: 'initialize',
      payload: {
        config: { id: 'cfg' },
        host: {
          path: './host.ts',
          url: `data:text/javascript,${encodeURIComponent(module)}`,
          operations: [],
          controllers: [],
          functions: [],
          renderers: [],
          choreographies: [],
          setup: true,
        },
      },
    });
    await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));
    expect(page.setupSeen).toEqual(['function', 'function', inits]);
  });
});

describe('preview.ts shader templates (spec 060 phase 4)', () => {
  const names = {
    operations: [],
    controllers: [],
    functions: [],
    renderers: [],
    choreographies: [],
    setup: false,
  };
  const hosts: Record<string, unknown> = {
    // A bundled module that exports nothing the program declares
    'trusted host': {
      path: './host.ts',
      url: 'data:text/javascript,export const renderers = {};',
      ...names,
    },
    'stub host': { path: './host.ts', stub: true, ...names },
    'no host': undefined,
  };

  test.each(['trusted host', 'stub host', 'no host'])(
    'templates reach EligiusResourceImporter (%s)',
    async kind => {
      const inits = h.initCalls;
      send({
        type: 'initialize',
        payload: {
          config: { id: 'cfg' },
          ...(hosts[kind] ? { host: hosts[kind] } : {}),
          templates: { 'shader/a.frag': 'x' },
        },
      });
      await vi.waitFor(() => expect(h.initCalls).toBe(inits + 1));

      const last = h.registrations[h.registrations.length - 1] as {
        templates?: Record<string, string>;
      };
      expect(last.templates).toEqual({ 'shader/a.frag': 'x' });
    }
  );
});

describe('a presentation with ids like those of the preview (F096)', () => {
  test('the preview keeps its own controls and leaves those of the presentation alone', async () => {
    document.getElementById('eligius-container')!.innerHTML =
      '<div id="controls" style="display: none"></div>' +
      '<input id="scrubber" type="range" max="20" value="4"><select id="timeline-select"></select>';
    await initializeWith({ id: 'c', timelines: [{ uri: 'intro' }, { uri: 'outro' }] });
    h.engineCalls.length = 0;
    h.engineListeners.get('time')?.(12);

    expect(byId('controls').style.display).toBe('block');
    expect((byId('scrubber') as HTMLInputElement).value).toBe('12');
    const theirs = document.getElementById('scrubber') as HTMLInputElement;
    expect([theirs.max, theirs.value]).toEqual(['20', '4']);
    expect(document.getElementById('controls')?.style.display).toBe('none');
    expect(document.getElementById('timeline-select')?.childElementCount).toBe(0);

    theirs.dispatchEvent(new Event('input', { bubbles: true }));
    theirs.dispatchEvent(new Event('change', { bubbles: true }));
    expect(h.engineCalls).toEqual([]);
    expect(byId('time-readout').textContent).toBe('12.0s / 1:00.0');
  });

  test('every id of the template but the container has the prefix', () => {
    const ids = Array.from(document.querySelectorAll('[id]')).map(element => element.id);
    expect(ids.filter(id => !id.startsWith('eligian-preview-'))).toEqual(['eligius-container']);
  });
});

describe('the position after a compile error (F099)', () => {
  const config = { id: 'c', timelines: [{ uri: 'intro', duration: 60 }] };
  const showError = async () => {
    const destroys = h.destroyCalls;
    send({ type: 'showError', payload: { errors: [{ message: 'x' }] } });
    await vi.waitFor(() => expect(h.destroyCalls).toBe(destroys + 1));
  };
  afterEach(() => {
    h.engineState.position = 0;
    h.initError = undefined;
  });

  test('comes back with the next compile that succeeds', async () => {
    h.engineState.position = 40;
    await initializeWith(config);
    h.engineState.position = 0;
    await showError();
    // A second error, and an engine that does not start: neither replaces the position
    send({ type: 'showError', payload: { errors: [{ message: 'y' }] } });
    h.initError = new Error('no');
    await initializeWith(config);
    h.initError = undefined;
    h.engineCalls.length = 0;

    await initializeWith(config);
    expect(h.engineCalls).toEqual([['seek', 40]]);

    // Used once: that engine stands at the start again
    await showError();
    h.engineCalls.length = 0;
    await initializeWith(config);
    expect(h.engineCalls).toEqual([]);
  });
});
