// The panels of the presentation, as HTML: what record.mjs wrote down from the engine, made
// readable. Nothing in them is typed in by hand but the words around the facts.
const escapeHtml = value =>
  String(value).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const code = value => `<code>${escapeHtml(value)}</code>`;
const unquote = value => value.replace(/^"(.*)"$/, '$1');

/** How the actions of the specimen are called in the texts */
const NAMES = { '#sun': 'the sun', '#ready': '“Ready…”', '#go': '“Go!”', '#hare': 'the hare', '#tortoise': 'the tortoise' };
const nameOf = target => NAMES[target] ?? code(target);

const panel = (id, title, body) => `<div class="panel" id="${id}">
  <p class="title"><code>${escapeHtml(title)}</code></p>
  <div class="sheet">
${body}
  </div>
</div>`;
const list = (rows, kind = '') => `    <ol${kind && ` class="${kind}"`}>
${rows.map(row => `      ${kind ? row : row.replace(/^<li>(.*)<\/li>$/s, '<li><span>$1</span></li>')}`).join('\n')}
    </ol>`;
const say = text => `    <p>${text}</p>`;
const dot = phase => `<i class="${phase}">${phase}</i>`;

// ---- The crate: the operation data of the run that chapter 3 follows ---------------------------------

const parcel = (key, value, change = '') =>
  `    <li${change} data-key="${key}"><b>${key}</b> <span>${escapeHtml(value)}</span></li>`;
/** One picture of the crate: what is in it, what is new in it, and what just fell out */
const crateState = (index, title, before, data) => {
  const rows = [
    ...Object.entries(data).map(([key, value]) => parcel(key, value, key in before ? '' : ' class="new"')),
    ...Object.entries(before).filter(([key]) => !(key in data)).map(([key, value]) => parcel(key, value, ' class="gone"')),
  ];
  return `<div class="state" id="crate-${index}">
  <h2>${title}</h2>
  <ul>
${rows.join('\n') || '    <li class="empty">empty</li>'}
  </ul>
</div>`;
};
function crate({ ticks }) {
  const followed = ticks.flatMap(({ runs }) => runs).find(({ action, phase }) => action === '#go' && phase === 'start');
  const states = [crateState(0, 'start operations', {}, {})];
  let before = {};
  followed.operations.forEach(({ name, merged, after }, i) => {
    const place = `${i + 1} of ${followed.operations.length}`;
    states.push(crateState(states.length, `${name} <small>${place}, before</small>`, before, merged));
    states.push(crateState(states.length, `${name} <small>${place}, after</small>`, merged, after));
    before = after;
  });
  return `<div class="panel" id="crate">
  <p class="title"><code>operationData</code></p>
  <div id="states">
${states.join('\n')}
  </div>
</div>`;
}

// ---- The rest ------------------------------------------------------------------------------------------

/** The part of the configuration about one action, as it is but shorter */
function json(configuration) {
  const [{ uri, timelineActions }] = configuration.timelines;
  const { duration, startOperations } = timelineActions.find(({ startOperations: [first] }) => first.operationData.selector === '#go');
  const operations = startOperations.map(
    ({ systemName, operationData }) => `      { "systemName": "${systemName}",\n        "operationData": ${JSON.stringify(operationData).replace(':', ': ').replace(/^\{(.*)\}$/, '{ $1 }')} }`
  );
  return `{ "uri": "${uri}",
  "timelineActions": [{
    "duration": { "start": ${duration.start}, "end": ${duration.end} },
    "startOperations": [
${operations.join(',\n')}
    ], … }] }`;
}

export function panels(recording, configuration, source) {
  const { names, init, actions, nap, prizes, derailed, refused, bus, end, click, jump, destroyed, imported, windows } = recording;
  const count = names.operations.length + names.controllers.length + names.providers.length;

  /** The schedule: an end goes before a start at the same moment */
  const schedule = actions
    .flatMap(({ target, start, end: stop }) => [
      { at: start, phase: 'start', target },
      ...(stop === null ? [] : [{ at: stop, phase: 'end', target }]),
    ])
    .sort((a, b) => a.at - b.at || (a.phase === b.phase ? 0 : a.phase === 'end' ? -1 : 1));

  const loaded = init.filter(({ name }) => name === 'request-translation');
  const [first] = init.filter(({ kind }) => kind === 'run');

  // The way through `prizes`, by the scope of the loop
  const rounds = prizes.operations.filter(({ name }) => name === 'selectElement');
  const round = ({ scope, after }) =>
    list([
      `<li><b>$scope.loopIndex</b> <span>${scope.loopIndex}</span></li>`,
      `<li><b>$scope.currentItem</b> <span>${escapeHtml(scope.currentItem)}</span></li>`,
      `<li class="found"><b>selectedElement</b> <span>${escapeHtml(after.selectedElement)}</span></li>`,
    ], 'data');
  const path = prizes.operations.map(({ name }) => name);

  const [change] = click.filter(({ kind }) => kind === 'bus');
  const answers = click.filter(({ name }) => name === 'request-translation');
  const runOf = click.find(({ kind }) => kind === 'run');
  const jumped = jump.filter(({ kind }) => kind === 'run');
  const messages = bus.filter(({ method }) => method === 'broadcast');
  const near = messages.findIndex(({ name, args: [at] }) => name === 'timeline-time' && at === 4.9);

  return [
    panel('p-json', 'configuration.json', `    <pre>${escapeHtml(json(configuration))}</pre>`),
    panel(
      'p-names',
      'EligiusResourceImporter',
      list([
        `<li><b>${names.operations.length}</b> operations</li>`,
        `<li><b>${names.controllers.length}</b> controllers</li>`,
        `<li><b>${names.providers.filter(name => name.endsWith('Source')).length}</b> clocks</li>`,
        `<li><b>${count - names.operations.length - names.controllers.length - 4}</b> other parts</li>`,
      ], 'numbers') + `\n${say(`This program asks for ${imported.length} of them. Your own go in the same cabinet.`)}`
    ),
    panel('p-refused', 'Error', `    <p class="error">${code(refused)}</p>`),
    panel(
      'p-made',
      'createEngine(configuration)',
      list(['engine', 'eventbus', 'localeManager', 'services', 'destroy()'].map(name => `<li>${code(name)}</li>`), 'chips')
    ),
    panel(
      'p-init',
      'engine.init()',
      list([
        `<li>${code('layoutTemplate')} becomes the page</li>`,
        '<li>The texts and the clock are ready</li>',
        `<li>${code('initActions')} run: ${first.operations.length} operations here</li>`,
        `<li>The signs ask for their words: ${loaded.map(({ answer }) => `“${escapeHtml(answer)}”`).join(' and ')}</li>`,
        `<li>The engine says ${code(init[init.length - 1].name)}</li>`,
      ])
    ),
    panel(
      'p-schedule',
      'schedule',
      list(schedule.map(({ at, phase, target }) => `<li><b>${at}</b> ${dot(phase)} ${nameOf(target)}</li>`), 'events')
    ),
    panel(
      'p-nap',
      `one tick: ${nap.from} → ${nap.to}`,
      list(nap.runs.map(({ action, phase }) => `<li>${dot(phase)} ${nameOf(action)}</li>`))
    ),
    crate(recording),
    panel(
      'p-prizes',
      'action prizes(runners)',
      list(
        [...new Set(prizes.operations.map(({ index }) => index))]
          .sort((a, b) => a - b)
          .map(index => {
            const { name } = prizes.operations.find(operation => operation.index === index);
            const depth = { selectElement: 1, when: 1, addClass: 2, otherwise: 1, endWhen: 1 }[name] ?? 0;
            return `<li style="--in: ${depth}">${code(name)}</li>`;
          }),
        'operations'
      )
    ),
    ...rounds.map((operation, i) => panel(`p-round-${i + 1}`, `round ${i + 1} of ${rounds.length}`, round(operation))),
    panel(
      'p-values',
      'where a value lives',
      list([
        '<li><b>$operationdata</b> the crate: this run only</li>',
        '<li><b>$scope</b> the loop, and the variables of the action</li>',
        '<li><b>$globaldata</b> a shelf that every action can reach</li>',
      ], 'data')
    ),
    panel(
      'p-derailed',
      'engine.on(\'error\')',
      `    <p class="error">${code(derailed.message)}</p>\n${say(`Next, on time: ${derailed.later.map(({ action, phase }) => `${dot(phase)} ${nameOf(action)}`).join(', ')}.`)}\n${say(`A selector that finds nothing is only a warning: ${code(recording.warned)}`)}`
    ),
    panel(
      'p-bus',
      'eventbus',
      list(messages.slice(near, near + 5).map(({ name, args }) => `<li>${code(name)} <b>${args.map(value => JSON.stringify(value)).join(', ')}</b></li>`), 'log')
    ),
    panel(
      'p-end',
      'eventbus',
      list(end.map(({ kind, name, action, operations }) =>
        kind === 'bus' ? `<li>${code(name)}</li>` : `<li>${operations} operations of ${code(action)}</li>`
      ))
    ),
    panel('p-controllers', 'controllers', list(names.controllers.map(name => `<li>${code(name.replace('Controller', ''))}</li>`), 'chips')),
    panel(
      'p-click',
      'a click',
      list([
        `<li>${code('DOMEventListenerController')} hears it</li>`,
        `<li>It starts ${code(runOf.action)}</li>`,
        `<li>${code(runOf.operations[0].name)} calls ${code(change.name)} <b>${change.args.map(value => JSON.stringify(value)).join(', ')}</b></li>`,
      ])
    ),
    panel(
      'p-answers',
      'eventbus',
      list([
        `<li>${code(change.name)} <b>${change.args.map(value => JSON.stringify(value)).join(', ')}</b></li>`,
        ...answers.map(({ name, args, answer }) => `<li>${code(name)} <b>${args.map(unquote).join('')}</b> → “${escapeHtml(answer)}”</li>`),
      ], 'log')
    ),
    panel(
      'p-ask',
      'your own code',
      `    <pre>engine.on('time', at =&gt; …)
eventbus.on('language-change', …)
eventbus.request('request-current-language')</pre>`
    ),
    panel(
      'p-message',
      `channel "${windows.channel}"`,
      list(windows.talk.map(({ who, name, args }) => `<li><i class="${who}">${who === 'here' ? 'here' : 'there'}</i> ${code(name)} <b>${args.map(value => JSON.stringify(value)).join(', ')}</b></li>`), 'log')
    ),
    panel(
      'p-dropped',
      'console',
      `    <p class="error">${code(windows.dropped)}</p>\n${say(`Opened late, and told at once: ${code(windows.late.name)} “${escapeHtml(windows.late.args[0])}”.`)}`
    ),
    panel(
      'p-jump',
      'engine.seek(2)',
      list(jumped.map(({ action, phase }) => `<li>${dot(phase)} ${nameOf(action)}</li>`))
    ),
    panel(
      'p-routes',
      'the address of the page',
      list([
        `<li><b>#/go</b> opens the page at ${recording.routes.find(({ name }) => name === 'go').position} seconds</li>`,
        '<li>You go somewhere: the Back button remembers it</li>',
        '<li>The story moves on by itself: the address just follows</li>',
      ], 'data')
    ),
    panel(
      'p-frames',
      'engine.onFrame()',
      list([
        `<li>${code('update')} new values</li>`,
        `<li>${code('render')} the drawing</li>`,
        `<li>${code('overlay')} the labels on top</li>`,
      ])
    ),
    panel('p-ramp', 'index.eligian', `    <pre>${escapeHtml(source.ramp)}</pre>\n${say('This is the line that moves the camera now.')}`),
    `<div class="panel" id="p-live">
  <p class="title"><code>this page, right now</code></p>
  <div class="sheet" id="live"></div>
</div>`,
    panel(
      'p-destroyed',
      'engine.destroy()',
      list([
        '<li>The clock stops</li>',
        ...destroyed.filter(({ kind }) => kind === 'run').map(({ action, phase }) => `<li>${dot(phase)} ${nameOf(action)}, the only one still up</li>`),
        `<li>The end operations of ${code('initActions')}</li>`,
        '<li>Controllers go, the page is empty</li>',
      ])
    ),
  ];
}
