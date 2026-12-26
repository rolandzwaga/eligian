// Records specimen.eligian for the music box: plays it on the installed Eligius, and writes down
// every operation: what was in the operation data, what the configuration put in, what it left.
// Nothing in recording.json is written by hand.
//
//   node website/engine/record.mjs           writes recording.json and the crate in layout.html
//   node website/engine/record.mjs --check   fails when they are not what the engine does now
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const temp = path.join(here, '../dist/engine');
mkdirSync(temp, { recursive: true });
const compiled = path.join(temp, 'specimen.json');
execFileSync(process.execPath, [
  path.join(root, 'packages/cli/bin/cli.js'),
  ...[path.join(here, 'specimen.eligian'), '-o', compiled],
]);
const configuration = JSON.parse(readFileSync(compiled, 'utf8'));

// ---- A page without a browser, and a clock that does not depend on how fast this computer is ----

const { window } = new JSDOM(
  `<!doctype html><div id="${configuration.containerSelector.slice(1)}"></div>`,
  { pretendToBeVisual: true }
);
const waiting = [];
let now = 0;
let ids = 0;
const after = (delay, run) => {
  waiting.push({ id: ++ids, at: now + Math.max(0, delay), run });
  return ids;
};
const cancel = id => {
  const index = waiting.findIndex(entry => entry.id === id);
  if (index >= 0) waiting.splice(index, 1);
};
const FRAME = 1000 / 60;
const requestAnimationFrame = run => {
  const at = (Math.floor(now / FRAME + 1e-6) + 1) * FRAME;
  return after(at - now, () => run(at));
};
const clock = { requestAnimationFrame, cancelAnimationFrame: cancel };
for (const name of ['document', 'HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'DOMParser']) {
  globalThis[name] = window[name];
}
Object.assign(globalThis, { window }, clock);
Object.assign(window, clock);
const { EligiusResourceImporter, EngineFactory } = await import('eligius');
const real = { performance, setTimeout, clearTimeout };
Object.assign(globalThis, {
  performance: { now: () => now },
  setTimeout: (run, delay = 0) => after(delay, run),
  clearTimeout: cancel,
});

// ---- The recording --------------------------------------------------------------------------------

/** Operation data as text: an element as its tag, everything else as JSON */
const show = value => {
  if (value?.jquery) return value.toArray().map(element => `<${element.localName}#${element.id}>`).join('');
  return JSON.stringify(value);
};
const copy = data => Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [key, show(value)]));

// A tick is everything that runs at one moment of the clock. The `time` event is not its end: the
// starts of a tick wait until its ends have finished, so they run just after that event. Every run
// says on which side of it it was.
const ticks = [];
let position = 0;
let tick;
let runs = [];

const importer = new EligiusResourceImporter();
const operations = new Set(importer.getOperationNames());
const recorder = {
  import(name) {
    const module = importer.import(name);
    if (!operations.has(name)) return module;
    const operation = module[name];
    return {
      [name]: Object.assign(function (merged) {
        const { currentIndex: index, action, operations: list } = this;
        // The operation data of an action goes from hand to hand: a first operation is a new run
        if (index === 0) {
          const phase = list === action.startOperations ? 'start' : 'end';
          runs.push({ action: action.name, phase, waited: tick !== undefined, operations: [] });
        }
        const configured = copy(list[index].operationData);
        const before = copy(merged);
        const result = operation.call(this, merged);
        const after = copy(result);
        runs.at(-1).operations.push({ name, configured, merged: before, after });
        return result;
      }, operation),
    };
  },
};
for (const name of Object.getOwnPropertyNames(EligiusResourceImporter.prototype)) {
  if (!(name in recorder) && typeof importer[name] === 'function') recorder[name] = importer[name].bind(importer);
}

const { engine } = new EngineFactory(recorder, window).createEngine(configuration);
engine.on('error', error => {
  throw new Error(`The specimen fails: ${error.message}`);
});
engine.on('time', to => {
  tick = { from: position, to };
  position = to;
});
const flush = () => new Promise(resolve => setImmediate(resolve));
const [timeline] = configuration.timelines;
const started = engine.init().then(() => engine.start());
while (position < timeline.duration) {
  await flush();
  if (runs.length) ticks.push({ ...tick, runs });
  [runs, tick] = [[], undefined];
  waiting.sort((a, b) => a.at - b.at || a.id - b.id);
  const next = waiting.shift();
  if (!next) throw new Error(`The clock stopped at ${position}`);
  now = Math.max(now, next.at);
  next.run();
}
await flush();
if (runs.length) ticks.push({ ...tick, runs });
await started;
Object.assign(globalThis, real);

const eligius = JSON.parse(readFileSync(path.join(root, 'node_modules/eligius/package.json'), 'utf8')).version;
const actions = timeline.timelineActions.map(({ name, duration, startOperations, endOperations }) => ({
  name,
  target: startOperations[0].operationData.selector,
  ...duration,
  startOperations: startOperations.map(({ systemName }) => systemName),
  endOperations: endOperations.map(({ systemName }) => systemName),
}));
const recording = { eligius, uri: timeline.uri, duration: timeline.duration, actions, ticks };

// ---- The crate: the operation data of the run that the presentation follows ------------------------

const followed = ticks
  .flatMap(tick => tick.runs)
  .find(run => run.phase === 'start' && run.operations[0].configured.selector === '"#go"');
const escapeHtml = value => value.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const row = (key, value, change = '') =>
  `    <li${change} data-key="${key}"><b>${key}</b> <span>${escapeHtml(value)}</span></li>`;
/** One picture of the crate: what is in it, what is new in it, and what just fell out */
const state = (index, title, before, data) => {
  const rows = [
    ...Object.entries(data).map(([key, value]) => row(key, value, key in before ? '' : ' class="new"')),
    ...Object.entries(before).filter(([key]) => !(key in data)).map(([key, value]) => row(key, value, ' class="gone"')),
  ];
  return `<div class="state" id="crate-${index}">
  <h2>${title}</h2>
  <ul>
${rows.join('\n') || '    <li class="empty">empty</li>'}
  </ul>
</div>`;
};
let before = {};
const states = [state(0, 'start operations', {}, {})];
followed.operations.forEach(({ name, merged, after }, i) => {
  const place = `${i + 1} of ${followed.operations.length}`;
  states.push(state(states.length, `${name} <small>${place}, before</small>`, before, merged));
  states.push(state(states.length, `${name} <small>${place}, after</small>`, merged, after));
  before = after;
});

// It has a place of its own in the page
const [first, last] = ['<!-- record.mjs writes this -->', '<!-- until here -->'];
const page = readFileSync(path.join(here, 'layout.html'), 'utf8').replaceAll('\r\n', '\n');
const [top, , end] = page.split(new RegExp(`(?<=${first})([\\s\\S]*)(?=${last})`));
if (!end) throw new Error('layout.html has no place for the crate');
const layout = `${top}\n${states.join('\n')}\n${end}`;

const files = {
  'recording.json': `${JSON.stringify(recording, null, 2)}\n`,
  'layout.html': layout,
};
for (const [name, text] of Object.entries(files)) {
  const file = path.join(here, name);
  if (!process.argv.includes('--check')) writeFileSync(file, text);
  else if (readFileSync(file, 'utf8').replaceAll('\r\n', '\n') !== text) {
    throw new Error(`${name} is not what Eligius ${eligius} does: run node website/engine/record.mjs`);
  }
}
process.exit(0);
