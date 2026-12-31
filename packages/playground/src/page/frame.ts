/**
 * The presentation of the playground, in an iframe of its own with `sandbox="allow-scripts"`: the
 * program is somebody's code, and it cannot reach the website from there. It has no address (the
 * page makes it with `srcdoc`), so nobody can open it outside that sandbox.
 */
import { EligiusResourceImporter, EngineFactory, type IEngineFactoryResult } from 'eligius';
import $ from 'jquery';
import lottie from 'lottie-web';
import { createEngineLifecycleQueue } from '../../../extension/media/engine-lifecycle-queue.js';
import {
  capturePlayhead,
  type PlayheadSnapshot,
  restorePlayhead,
} from '../../../extension/media/playhead.js';
import { timelinesOf } from '../../../extension/media/preview-controls.js';
import type { FromFrame, ToFrame } from '../frame-protocol.js';
import type { Compiled } from '../protocol.js';

// Operations and controllers expect them on the window, as in a bundle
Object.assign(window, { $, jQuery: $, lottie });

const post = (message: FromFrame) => parent.postMessage(message, '*');
const report = (error: unknown) =>
  post({ type: 'error', message: error instanceof Error ? error.message : String(error) });

const styles = document.head.appendChild(document.createElement('style'));
let running: IEngineFactoryResult | undefined;
/** Where the presentation was, until a version that works takes over */
let playhead: PlayheadSnapshot | undefined;

const queue = createEngineLifecycleQueue<Compiled>({
  initialize: async ({ config, templates }) => {
    const isFirst = running === undefined && playhead === undefined;
    playhead = capturePlayhead(running?.engine ?? null) ?? playhead;
    await running?.destroy();
    running = undefined;
    const importer = new EligiusResourceImporter({ templates: { ...templates } });
    const next = new EngineFactory(importer, window, { motion: 'system' }).createEngine(config);
    next.engine.on('error', report);
    await next.engine.init();
    running = next;
    if (playhead) await restorePlayhead(next.engine, playhead, timelinesOf(config));
    else if (isFirst && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await next.engine.start();
    }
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

async function receive(message: ToFrame): Promise<void> {
  switch (message.type) {
    case 'show':
      styles.textContent = message.css;
      return queue.initialize(message.compiled);
    case 'css':
      styles.textContent = message.css;
      return;
    case 'play':
      return play();
    case 'pause':
      return running?.engine.pause();
    case 'seek':
      await running?.engine.seek(message.position);
  }
}

addEventListener('message', event => {
  if (event.source === parent) receive(event.data).catch(report);
});

let last = '';
setInterval(() => {
  if (!running) return;
  const { position, duration, playState } = running.engine;
  const state: FromFrame = { type: 'state', position, duration, playing: playState === 'playing' };
  const text = JSON.stringify(state);
  if (text !== last) post(state);
  last = text;
}, 100);

post({ type: 'ready' });
