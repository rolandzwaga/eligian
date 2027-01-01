/**
 * The presentation of the playground, in an iframe of its own without `allow-same-origin`: the
 * program is somebody's code, and it cannot reach the website from there. It has no address (the
 * page makes it with `srcdoc`), so nobody can open it outside that sandbox.
 */
import * as eligius from 'eligius';
import {
  EligiusResourceImporter,
  EngineFactory,
  Eventbus,
  type IEngineFactoryResult,
  type TLanguageCode,
} from 'eligius';
import $ from 'jquery';
import lottie from 'lottie-web';
import { createEngineLifecycleQueue } from '../../../extension/media/engine-lifecycle-queue.js';
import {
  type HostPayload,
  hostRegistrations,
  runHostSetup,
} from '../../../extension/media/host-registrations.js';
import { isKeyboardTimeline } from '../../../extension/media/keyboard-timeline.js';
import {
  capturePlayhead,
  jumpTo,
  type PlayheadSnapshot,
  restorePlayhead,
} from '../../../extension/media/playhead.js';
import { initialLanguage, timelinesOf } from '../../../extension/media/preview-controls.js';
import { scrollSelectorOf } from '../../../extension/media/scroll-check.js';
import { createMessageRelay, relayTransport } from '../../../shared-utils/src/message-relay.js';
import type { FromFrame, MovedBy, ToFrame } from '../frame-protocol.js';
import type { Compiled } from '../protocol.js';
import { gsapFor } from './gsap.js';

/** Storage for as long as the frame is there: without an origin, a browser gives it none */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: index => [...items.keys()][index] ?? null,
    getItem: name => items.get(name) ?? null,
    setItem: (name, value) => void items.set(name, String(value)),
    removeItem: name => void items.delete(name),
    clear: () => items.clear(),
  };
}
for (const name of ['localStorage', 'sessionStorage']) {
  Object.defineProperty(window, name, { value: memoryStorage(), configurable: true });
}

// Operations and controllers expect them on the window, as in a bundle
Object.assign(window, { $, jQuery: $, lottie });

const post = (message: FromFrame) => parent.postMessage(message, '*');

/** One message for each: an init block can have several operations that fail */
function report(error: unknown): void {
  const inner = error instanceof Error ? (error as { errors?: unknown }).errors : undefined;
  for (const one of Array.isArray(inner) ? inner : [error]) {
    const { actionId, phase, operationSystemName, operationIndex, operationPath } = one ?? {};
    post({
      type: 'error',
      message: one instanceof Error ? one.message : String(one),
      actionId,
      phase,
      operationSystemName,
      operationIndex,
      operationPath: operationPath?.map(
        ({ systemName, index }: { systemName: string; index: number }) => ({ systemName, index })
      ),
    });
  }
}

interface Running extends IEngineFactoryResult {
  readonly config: Compiled['config'];
}

const eventbus = new Eventbus();
const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let running: Running | undefined;
let isFirst = true;
/** Where the presentation was, until a version that works takes over */
let playhead: PlayheadSnapshot | undefined;
let language: string | undefined;

function movedBy({ config, engine }: Running): MovedBy {
  const uri = engine.currentTimelineUri;
  if (isKeyboardTimeline(config.timelines, uri)) return 'keys';
  return scrollSelectorOf(config.timelines, uri) === undefined ? 'clock' : 'scroll';
}

/** The first timeline plays at once, unless it moves by itself for who asked for less, or has sound */
async function start(now: Running): Promise<void> {
  const isFilm = now.config.timelines[0]?.type === 'mediaplayer';
  if (movedBy(now) !== 'clock' || !(isCalm || isFilm)) await now.engine.start();
}

function setLanguage(code: string | undefined): void {
  if (code) eventbus.broadcast('language-change', [code as TLanguageCode]);
}

/** The presentation has no `BroadcastChannel` in common with another one: the page passes them on */
const relay = createMessageRelay();
relay.join('page', message => post({ type: 'relay', message }));

/** With what gsap.ts loads: HOST_PACKAGES of ../packages.ts */
const packages = {
  eligius,
  jquery: $,
  'lottie-web': lottie,
};

const queue = createEngineLifecycleQueue<Compiled & { readonly host?: HostPayload }>({
  initialize: async ({ config, templates, host }) => {
    // First, so that a module that fails leaves the last version that worked
    const gsapPackages = await gsapFor(config, host?.url);
    const { registrations, setup } = await hostRegistrations(host, async code =>
      new Function('packages', code)({ ...packages, ...gsapPackages })
    );
    // What media/gsap-shim.cjs hands to Eligius
    Object.assign(window, { __eligianGsap: (window as { gsap?: unknown }).gsap });
    playhead = capturePlayhead(running?.engine ?? null) ?? playhead;
    await running?.destroy().catch(report);
    running = undefined;
    const importer = new EligiusResourceImporter({
      ...registrations,
      templates: { ...templates },
    });
    const factory = new EngineFactory(importer, window, {
      eventbus,
      motion: 'system',
      messages: { transport: relayTransport(relay, 'engine') },
    });
    const next: Running = { ...factory.createEngine(config), config };
    next.engine.on('error', report);
    if (setup) runHostSetup(setup, next.engine, eventbus);
    await next.engine.init();
    running = next;
    const wanted = initialLanguage(config, language);
    if (wanted !== config.language) setLanguage(wanted);
    if (playhead) await restorePlayhead(next.engine, playhead, timelinesOf(config));
    else if (isFirst) await start(next);
    isFirst = false;
    playhead = undefined;
  },
  destroy: async () => {},
});

async function play(): Promise<void> {
  const engine = running?.engine;
  if (!engine) return;
  // At the end, play starts again
  if (engine.duration !== undefined && engine.position >= engine.duration) await engine.seek(0);
  await engine.start();
}

function setStyles(sheets: readonly string[]): void {
  for (const old of document.querySelectorAll('style[data-program]')) old.remove();
  for (const css of sheets) {
    const style = document.head.appendChild(document.createElement('style'));
    style.dataset.program = '';
    style.textContent = css;
  }
}

async function receive(message: ToFrame): Promise<void> {
  switch (message.type) {
    case 'show':
      setStyles(message.css);
      return queue.initialize({ ...message.compiled, host: message.host });
    case 'relay':
      return relay.send({ ...message.message, from: 'page' });
    case 'css':
      return setStyles(message.css);
    case 'play':
      return play();
    case 'pause':
      return running?.engine.pause();
    case 'seek':
      await running?.engine.seek(message.position);
      return;
    case 'timeline':
      if (running) {
        const jump = { timelineUri: message.uri, position: 0, play: !isCalm };
        const problem = await jumpTo(running.engine, jump, timelinesOf(running.config));
        if (problem) report(problem);
      }
      return;
    case 'language':
      language = message.code;
      setLanguage(language);
  }
}

addEventListener('message', event => {
  if (event.source === parent) receive(event.data).catch(report);
});

let last = '';
setInterval(() => {
  if (!running) return;
  const { position, duration, playState, currentTimelineUri: timeline } = running.engine;
  const playing = playState === 'playing';
  const by = movedBy(running);
  const state: FromFrame = { type: 'state', position, duration, playing, timeline, movedBy: by };
  const text = JSON.stringify(state);
  if (text !== last) post(state);
  last = text;
}, 100);

post({ type: 'ready' });
