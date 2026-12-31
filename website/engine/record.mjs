// Records specimen.eligian for the music box: plays it on the installed Eligius, and writes down
// what the engine does: every operation with its data, every message on the event bus, and in which
// order. Nothing in recording.json is written by hand, and neither are the panels in layout.html
// that show it. page.json is the schedule of the page itself (index.eligian), for its last chapter.
//
//   node website/engine/record.mjs           writes the recordings and the panels
//   node website/engine/record.mjs --check   fails when they are not what the engine does now
//
// Both also fail when a written text of the page is no longer true (facts.mjs).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { checkFacts } from './facts.mjs';
import { panels } from './panels.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const temp = path.join(here, '../dist/engine');
mkdirSync(temp, { recursive: true });
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const compile = name => {
  const compiled = path.join(temp, `${name}.json`);
  execFileSync(process.execPath, [
    path.join(root, 'packages/cli/bin/cli.js'),
    ...[path.join(here, `${name}.eligian`), '--force', '-o', compiled],
  ]);
  return JSON.parse(read(compiled));
};
const configuration = compile('specimen');
const [timeline] = configuration.timelines;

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
Object.assign(globalThis, {
  performance: { now: () => now },
  setTimeout: (run, delay = 0) => after(delay, run),
  clearTimeout: cancel,
});
const flush = () => new Promise(resolve => setImmediate(resolve));
/** Lets the clock run, one callback at a time, until something is the case */
async function pass(done, each = () => {}) {
  await flush();
  for (let i = 0; !done(); i++) {
    each();
    waiting.sort((a, b) => a.at - b.at || a.id - b.id);
    const next = waiting.shift();
    if (!next || i > 5000) throw new Error('The clock of the recorder stopped');
    now = Math.max(now, next.at);
    next.run();
    await flush();
  }
  each();
}

// ---- What the engine does -------------------------------------------------------------------------

/** Data as text: an element as its tag, everything else as JSON */
const show = value => {
  if (value?.jquery) return value.toArray().map(element => `<${element.localName}#${element.id}>`).join('');
  if (value?.name?.endsWith?.('Controller')) return value.name;
  if (value?.localName) return `<${value.localName}#${value.id}>`;
  if (value?.startOperations) return `the action ${value.name}`;
  return JSON.stringify(value);
};
const copy = data => Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [key, show(value)]));

const importer = new EligiusResourceImporter();
const names = {
  operations: importer.getOperationNames(),
  controllers: importer.getControllerNames(),
  // Without the two that no configuration names
  providers: [...importer.getProviderNames().filter(name => !['BasePositionSource', 'isSeekable'].includes(name)), 'EligiusEngine'],
};
const isOperation = new Set(names.operations);

/** An engine that writes down what it does. `log` has everything in order */
function engineOf(config, options) {
  const log = [];
  /** The runs of an action's operation list. The data of an action goes from hand to hand */
  const runs = [];
  const scopes = new Map();
  const recorder = {
    import(name) {
      log.push({ kind: 'import', name });
      const module = importer.import(name);
      if (!isOperation.has(name)) return module;
      const operation = module[name];
      return {
        [name]: Object.assign(function (merged) {
          const { currentIndex: index, action, operations } = this;
          let bottom = this;
          while (bottom.parent) bottom = bottom.parent;
          let run = scopes.get(bottom);
          if (!run) {
            const phase = operations === action.startOperations ? 'start' : 'end';
            run = { kind: 'run', action: action.name, id: action.id, phase, operations: [] };
            scopes.set(bottom, run);
            runs.push(run);
            log.push(run);
          }
          const { loopIndex, loopLength, currentItem } = this;
          const step = {
            index,
            name,
            configured: copy(operations[index].operationData),
            merged: copy(merged),
            ...(loopLength === undefined ? {} : { scope: copy({ currentItem, loopIndex, loopLength }) }),
          };
          run.operations.push(step);
          const result = operation.call(this, merged);
          if (typeof result?.then === 'function') {
            step.promise = true;
            return result.then(value => {
              step.after = copy(value);
              return value;
            });
          }
          step.after = copy(result);
          return result;
        }, operation),
      };
    },
  };
  for (const name of Object.getOwnPropertyNames(EligiusResourceImporter.prototype)) {
    if (!(name in recorder) && typeof importer[name] === 'function') recorder[name] = importer[name].bind(importer);
  }
  const made = new EngineFactory(recorder, window, options).createEngine(config);
  const { engine, eventbus } = made;
  log.push({ kind: 'call', name: 'createEngine' });
  // The bus says everything twice as soon as somebody listens to all of it, so: around its broadcast
  for (const method of ['broadcast', 'request']) {
    const original = eventbus[method].bind(eventbus);
    eventbus[method] = (name, ...rest) => {
      const entry = { kind: 'bus', method, name, args: method === 'request' ? rest : rest[0] };
      if (!name.startsWith('timeline-duration') && name !== 'timeline-container-request') log.push(entry);
      const answer = original(name, ...rest);
      if (method === 'request') entry.answer = answer;
      return answer;
    };
  }
  const events = ['initialized', 'start', 'pause', 'seekStart', 'seekComplete', 'jumpStart', 'jumpEnd', 'timelineComplete', 'destroyed'];
  for (const name of events) engine.on(name, () => log.push({ kind: 'event', name }));
  engine.on('time', position => log.push({ kind: 'event', name: 'time', position }));
  engine.on('error', error => log.push({ kind: 'error', message: error.message }));
  return { ...made, log, runs };
}
const nameOf = Object.fromEntries(
  timeline.timelineActions.map(action => [action.id, action.startOperations[0].operationData.selector])
);
/** A run without what differs per recording */
const plain = ({ action, id, phase, operations }) => ({ action: nameOf[id] ?? action, phase, operations });
const between = (log, from, to) => log.slice(log.findIndex(from), to ? log.findIndex(to) : undefined);
const silent = async work => {
  const { error, warn } = console;
  console.error = console.warn = () => {};
  try {
    return await work();
  } finally {
    Object.assign(console, { error, warn });
  }
};

// From nothing to playing, and all the way to the end
const first = engineOf(configuration);
await first.engine.init();
const initLog = [...first.log];
const ticks = [];
let position = 0;
let seen = first.log.length;
let ended = false;
first.engine.on('timelineComplete', () => {
  ended = true;
});
void first.engine.start();
const collect = () => {
  // A tick is everything that runs at one moment of the clock. The `time` event is not its end: the
  // starts of a tick wait until its ends have finished, so they run just after that event.
  const fresh = first.log.slice(seen);
  seen = first.log.length;
  const time = fresh.findIndex(({ name, kind }) => kind === 'event' && name === 'time');
  const runs = fresh.filter(({ kind }) => kind === 'run');
  const to = time < 0 ? position : fresh[time].position;
  if (runs.length && !ended) {
    ticks.push({ from: position, to, runs: runs.map(run => ({ ...plain(run), waited: fresh.indexOf(run) > time })) });
  }
  position = to;
};
await pass(() => ended, collect);
const finish = first.log.findIndex(({ name }) => name === 'timeline-complete');
await pass(() => waiting.length === 0);
const atTheEnd = first.log.slice(finish);
const prizes = plain(atTheEnd.find(({ action }) => action === 'prizes'));

// What the bus says in the second around the start of Go
const busOf = log => log.filter(({ kind }) => kind === 'bus').map(({ method, name, args, answer }) => ({ method, name, args, ...(answer === undefined ? {} : { answer }) }));

// A click on the sign, which changes the language
seen = first.log.length;
window.document.querySelector('#go').dispatchEvent(new window.Event('click', { bubbles: true }));
await flush();
const click = first.log.slice(seen).map(entry => (entry.kind === 'run' ? { kind: 'run', ...plain(entry) } : entry));
const translated = window.document.querySelector('#go').textContent;

// Taken apart again
seen = first.log.length;
await first.destroy();
const destroyed = first.log.slice(seen);

// A jump back, from 5.5 to 2
const jumper = engineOf(configuration);
await jumper.engine.init();
void jumper.engine.start();
await pass(() => jumper.engine.position >= 5.5 - 1e-9);
jumper.engine.pause();
await flush();
seen = jumper.log.length;
await jumper.engine.seek(2);
const jump = jumper.log
  .slice(seen)
  .filter(({ kind }) => kind !== 'bus')
  .map(entry => (entry.kind === 'run' ? { kind: 'run', action: nameOf[entry.id], phase: entry.phase } : entry));
await jumper.destroy();

// A computer that dozes off for almost four seconds: one tick with many pins in it
const sleeper = engineOf(configuration);
await sleeper.engine.init();
void sleeper.engine.start();
await pass(() => sleeper.engine.position >= 0.9 - 1e-9);
seen = sleeper.log.length;
const dozedAt = sleeper.engine.position;
now += 3800;
await pass(() => sleeper.engine.position > 1);
await flush();
const nap = {
  from: dozedAt,
  to: sleeper.engine.position,
  runs: sleeper.log.slice(seen).filter(({ kind }) => kind === 'run').map(({ id, phase }) => ({ action: nameOf[id], phase })),
};
await sleeper.destroy();

// One operation that fails: the hare wants a file that is not there
globalThis.fetch = async () => ({ ok: false, status: 404, statusText: 'Not Found' });
const trouble = structuredClone(configuration);
const hare = trouble.timelines[0].timelineActions.find(({ startOperations }) => startOperations[0].operationData.selector === '#hare');
hare.name = 'Hare';
hare.startOperations.unshift({ ...hare.startOperations[0], id: 'load', systemName: 'loadJson', operationData: { url: './shoes.json' } });
const derailed = await silent(async () => {
  const { engine, log, destroy } = engineOf(trouble);
  await engine.init();
  void engine.start();
  await pass(() => engine.position >= 5);
  const all = [...log];
  await destroy();
  const at = all.findIndex(({ kind }) => kind === 'error');
  if (at < 0) throw new Error('The missing file does no harm');
  return {
    message: all[at].message,
    operations: hare.startOperations.map(({ systemName }) => systemName),
    later: all.slice(at).filter(({ kind }) => kind === 'run').map(({ id, phase }) => ({ action: nameOf[id], phase })),
  };
});

// A selector that finds nothing: the engine says so, and goes on
const typo = structuredClone(configuration);
typo.timelines[0].timelineActions.find(({ startOperations }) => startOperations[0].operationData.selector === '#hare').startOperations[0].operationData.selector = '#haer';
const warnings = [];
const warned = await silent(async () => {
  console.warn = (...words) => warnings.push(words.join(' '));
  const { engine, log, destroy } = engineOf(typo);
  await engine.init();
  void engine.start();
  await pass(() => engine.position >= 4);
  if (log.some(({ kind }) => kind === 'error')) throw new Error('A selector that finds nothing is an error now');
  await destroy();
  return warnings.find(text => text.includes('#haer'));
});
if (!warned) throw new Error('A selector that finds nothing gives no warning');

// Two windows on one channel: a question goes over, and the answer comes back. The program of the
// other one is the same, but it answers. Later one opens that did not hear the question
const channel = 'race';
const [question, vote] = [
  { name: 'ask', argumentTypes: ['string'], kept: true },
  { name: 'vote', argumentTypes: ['string'] },
];
const ends = [];
const transport = () => {
  const end = {};
  ends.push(end);
  return {
    send: data => ends.filter(other => other !== end).forEach(({ handler }) => handler?.(structuredClone(data))),
    onReceive: handler => Object.assign(end, { handler }),
    close: () => ends.splice(ends.indexOf(end), 1),
  };
};
const sends = (...args) => ({ id: args.join(), systemName: 'sendMessage', operationData: { messageName: args[0], messageArgs: args.slice(1) } });
const hears = (eventTopic, startOperations) => ({ id: eventTopic, name: eventTopic, eventName: 'message', eventTopic, startOperations });
const windowOf = (declarations, initActions, eventActions) => {
  const config = { ...structuredClone(configuration), messages: { channel, declarations }, eventActions };
  if (initActions.length) config.initActions[0].startOperations.push(...initActions);
  return engineOf(config, { messages: { transport } });
};
const talk = [];
const writesDown = (who, { eventbus }) => {
  // Without the last argument: who sent it, which is another text every time
  for (const { name } of [question, vote]) eventbus.on('message', (...args) => talk.push({ who, name: 'message', args: [name, ...args.slice(0, -1)] }), name);
};
const says = who => log => log.filter(({ kind }) => kind === 'run').flatMap(({ operations }) => operations)
  .filter(({ name }) => name === 'sendMessage')
  .map(({ configured }) => ({ who, name: 'sendMessage', args: [JSON.parse(configured.messageName), ...JSON.parse(configured.messageArgs)] }));
const there = windowOf([question, vote], [], [hears('ask', [sends('vote', 'tortoise')])]);
writesDown('there', there);
await there.engine.init();
const ours = windowOf([question, vote], [sends('ask', 'Who wins?')], [hears('vote', [])]);
writesDown('here', ours);
await ours.engine.init();
await flush();
const [asked, answered] = [says('here')(ours.log), says('there')(there.log)];
const [heardThere, heardHere] = ['there', 'here'].map(who => talk.filter(entry => entry.who === who));
let dropped;
const late = await silent(async () => {
  console.warn = (...words) => {
    dropped = words.join(' ');
  };
  const other = windowOf([question], [], []);
  const heard = [];
  other.eventbus.on('message', (...args) => heard.push({ name: 'ask', args: args.slice(0, -1) }), 'ask');
  await other.engine.init();
  await flush();
  // It does not have the vote on its list
  there.services.sendMessage('vote', ['hare']);
  await other.destroy();
  return heard[0];
});
if (!dropped || !late) throw new Error('The windows do not hear what they should');
const windows = { channel, talk: [...asked, ...heardThere, ...answered, ...heardHere].slice(0, 4), dropped, late };
await ours.destroy();
await there.destroy();

// An operation that does not exist: nothing starts
const unknown = structuredClone(configuration);
unknown.timelines[0].timelineActions[0].startOperations[0].systemName = 'selctElement';
let refused;
try {
  engineOf(unknown);
} catch (error) {
  refused = error.message;
}
if (!refused) throw new Error('An unknown operation does no harm');

// ---- The recording --------------------------------------------------------------------------------

const eligius = JSON.parse(read(path.join(root, 'node_modules/eligius/package.json'))).version;
const actions = timeline.timelineActions.map(({ duration, startOperations, endOperations }) => ({
  target: startOperations[0].operationData.selector,
  start: duration.start,
  end: duration.end ?? null,
  startOperations: startOperations.map(({ systemName }) => systemName),
  endOperations: endOperations.map(({ systemName }) => systemName),
}));
const names_ = entries => [...new Set(entries.filter(({ kind }) => kind === 'import').map(({ name }) => name))];
const recording = {
  eligius,
  uri: timeline.uri,
  duration: timeline.duration,
  names,
  actions,
  routes: configuration.routes.map(({ name, position: at }) => ({ name, position: at })),
  locales: configuration.locales,
  imported: names_(initLog),
  init: initLog
    .filter(({ kind }) => kind !== 'import')
    .map(entry => (entry.kind === 'run' ? { kind: 'run', ...plain(entry) } : entry)),
  ticks,
  bus: busOf(between(first.log, ({ name }) => name === 'timeline-play')).filter(({ method, name }) => method === 'broadcast' && name !== 'language-change').slice(0, 90),
  end: atTheEnd
    .filter(({ kind }) => kind === 'bus' || kind === 'run')
    .map(entry => (entry.kind === 'run' ? { kind: 'run', action: entry.action, operations: entry.operations.length } : { kind: 'bus', name: entry.name, args: entry.args })),
  prizes,
  click,
  translated,
  jump,
  nap,
  derailed,
  warned,
  refused,
  windows,
  destroyed: destroyed.map(entry => (entry.kind === 'run' ? { kind: 'run', action: nameOf[entry.id] ?? entry.action, phase: entry.phase } : entry)),
};

// ---- What it writes ---------------------------------------------------------------------------------

const checking = process.argv.includes('--check');
const keep = (name, text) => {
  const file = path.join(here, name);
  if (!checking) writeFileSync(file, text);
  else if (read(file) !== text) {
    throw new Error(`${name} is not what Eligius ${eligius} does: run node website/engine/record.mjs`);
  }
};
keep('recording.json', `${JSON.stringify(recording, null, 2)}\n`);

// The panels have a place of their own in the page
const [open, close] = ['<!-- record.mjs writes this -->', '<!-- until here -->'];
const layout = read(path.join(here, 'layout.html'));
if (!layout.includes(open) || !layout.includes(close)) throw new Error('layout.html has no place for the panels');
/** The lines of the program that move the camera while a panel shows them */
const program = read(path.join(here, 'index.eligian'));
const [, ramp] = /(at [^\n]*\[ animateParameter\("machine", "shot", 702, 703\) \])/.exec(program) ?? [];
if (!ramp) throw new Error('index.eligian has no shot 702');
keep(
  'layout.html',
  `${layout.slice(0, layout.indexOf(open) + open.length)}
${panels(recording, configuration, { ramp: ramp.replace(' [ ', ' [\n  ').replace(' ]', '\n]') }).join('\n')}
${layout.slice(layout.indexOf(close))}`
);

// The schedule of the page itself
const [own] = compile('index').timelines;
const label = ([first, second]) => {
  const { selector, parameter, from, to } = first.operationData ?? {};
  if (first.systemName === 'animateParameter') return `${parameter}: ${from} to ${to}`;
  return selector ?? second?.operationData?.selector ?? first.systemName;
};
const describe = ({ startOperations }) => {
  const [first] = startOperations;
  const what = startOperations.find(({ systemName }) => systemName === 'startAction')?.operationData?.actionOperationData?.what;
  return what ?? label(startOperations) ?? first.systemName;
};
const pageActions = own.timelineActions.map(action => [action.duration.start, action.duration.end ?? own.duration, describe(action)]);
keep('page.json', `{ "duration": ${own.duration}, "actions": [\n${pageActions.map(action => `  ${JSON.stringify(action)}`).join(',\n')}\n] }\n`);
// Last, so the recording is there to compare the texts with
checkFacts(recording, layout);
process.exit(0);
