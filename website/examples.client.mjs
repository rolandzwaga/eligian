// The page of one example: marks the lines that are playing, and opens the editor window with all
// its files. The program itself runs in the frame, as `eligian --bundle` made it.
const frame = document.getElementById('run');
const beside = document.querySelector('.code ol');
const dialog = document.getElementById('source');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('motion', !calm);
/** Whether the program runs by itself: not for the scroll position and the keys */
const plays = 'plays' in frame.dataset;

const linesOf = list =>
  [...list.querySelectorAll('[data-runs]')].map(line => ({ line, runs: JSON.parse(line.dataset.runs) }));
const lists = [beside, dialog.querySelector('ol')].map(list => ({ list, lines: linesOf(list), shown: '' }));

let engine = null;

/** Keeps the lines that are playing in sight, without moving the page */
function follow(list, on) {
  const [top, bottom] = [on[0].offsetTop, on[on.length - 1].offsetTop + on[on.length - 1].offsetHeight];
  const inSight = top >= list.scrollTop && bottom <= list.scrollTop + list.clientHeight;
  if (!inSight) list.scrollTo({ top: top - list.clientHeight / 4, behavior: calm ? 'auto' : 'smooth' });
}

function mark({ list, lines, ...state }, at) {
  const [timeline, now] = at;
  const on = lines.filter(({ runs }) =>
    runs.some(([uri, from, to]) => uri === timeline && now >= from && (to === null || now < to))
  );
  const shown = on.map(({ line }) => lines.findIndex(other => other.line === line)).join();
  if (shown === state.shown) return shown;
  for (const { line } of lines) line.classList.toggle('running', on.some(other => other.line === line));
  if (on.length) follow(list, on.map(({ line }) => line));
  return shown;
}

function tick() {
  requestAnimationFrame(tick);
  if (!engine) return;
  const at = [engine.currentTimelineUri, engine.position];
  lists[0].shown = mark(lists[0], at);
}

async function connect() {
  const ready = frame.contentWindow?.EligiusBundled?.ready;
  if (!ready) return;
  engine = await ready;
  // Nothing moves by itself for who asked for that
  if (calm && plays && engine.playState === 'playing') engine.pause();
}
frame.addEventListener('load', connect);
connect();
tick();

// The arrow keys work also when the frame does not have the focus
if ('keys' in frame.dataset) {
  const codes = { ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35 };
  for (const type of ['keydown', 'keyup']) {
    addEventListener(type, event => {
      const keyCode = codes[event.key];
      const inside = frame.contentDocument;
      if (!keyCode || !inside || dialog.open || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.target.closest?.('ol, [role="tab"]')) return;
      event.preventDefault();
      const { key, code, shiftKey } = event;
      inside.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode, shiftKey, bubbles: true }));
    });
  }
}

// ---- The editor window -------------------------------------------------------

const tabs = [...dialog.querySelectorAll('[role="tab"]')];
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
function choose(index, focus = false) {
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === index));
    tab.tabIndex = i === index ? 0 : -1;
    panels[i].hidden = i !== index;
  });
  dialog.querySelector('.path span').textContent = tabs[index].dataset.file;
  dialog.querySelector('.status b').textContent = tabs[index].dataset.language;
  tabs[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (focus) tabs[index].focus();
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => choose(i));
  tab.addEventListener('keydown', event => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    choose((to + tabs.length) % tabs.length, true);
  });
});

// The story waits, and goes on when the window closes
let goesOn = false;
document.querySelector('[data-source]').addEventListener('click', () => {
  goesOn = plays && engine?.playState === 'playing';
  if (goesOn) engine.pause();
  dialog.showModal();
  choose(0);
  panels[0].focus();
  if (!engine) return;
  lists[1].shown = '';
  lists[1].shown = mark(lists[1], [engine.currentTimelineUri, engine.position]);
  dialog.querySelector('.status span').textContent = lists[1].shown
    ? `The marked lines are playing at ${engine.position.toFixed(1)} s`
    : '';
});
dialog.addEventListener('click', ({ target }) => {
  // Outside the window is the dialog's backdrop
  if (target === dialog || target.closest('[data-close]')) dialog.close();
});
dialog.addEventListener('close', () => {
  if (goesOn) engine.start().catch(() => {});
  goesOn = false;
});
