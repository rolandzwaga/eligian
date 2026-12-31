/**
 * The speaker view (spec 067, phase 4): the notes, the clocks and the controls of a presentation
 * that plays in another window. Built as `dist/speaker-page.js`; `speaker-html.ts` has its HTML.
 */
import type { SpeakerData, SpeakerStop } from '../speaker-data.js';
import {
  randomId,
  type SpeakerAction,
  type SpeakerMessage,
  type StageState,
  speakerChannelName,
} from './messages.js';
import {
  clockText,
  currentNote,
  currentStop,
  nextNote,
  nextStop,
  type Position,
  previousStop,
} from './place.js';

const ASK_MS = 250;
/** Questions without an answer after which the stage is gone. Counted, as a hidden page asks less */
const MAX_UNANSWERED = 8;
const MAX_PENDING_MS = 3000;

const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;

/** Only when it changes: a screen reader reads every change of a live region. */
const setText = (id: string, text: string) => {
  const target = element(id);
  if (target.textContent !== text) target.textContent = text;
};

const PROBLEMS: Record<NonNullable<StageState['problem']>, string> = {
  'needs-click':
    'The browser plays no sound before somebody clicked in the stage. Click in it once, then play.',
  failed: 'The stage could not do that. Its console says why.',
};

export function startSpeakerView(data: SpeakerData, version: string): void {
  const channel = new BroadcastChannel(speakerChannelName(location.href));
  const startedKey = `${channel.name}:started`;
  const reloadedKey = `${channel.name}:reloaded`;

  let state: StageState | undefined;
  /** On another device than the stage (`eligian present --speaker`) */
  const isRemote = '__eligianRemote' in window;
  let unanswered = 0;
  /** Where the stage will be, so that a second press of Next goes one further */
  let pending: { readonly id: string; readonly at?: Position; readonly since: number } | undefined;

  const isAnswering = () => state !== undefined && unanswered < MAX_UNANSWERED;
  const place = (): Position | undefined => pending?.at ?? state;

  const request = (action: SpeakerAction) => {
    if (!state || !isAnswering()) return;
    const message: SpeakerMessage = {
      type: 'request',
      id: randomId(),
      stage: state.stage,
      action,
    };
    pending = {
      id: message.id,
      at: action.do === 'go' ? action : pending?.at,
      since: Date.now(),
    };
    channel.postMessage(message);
    show();
  };
  const goTo = (stop: SpeakerStop | undefined) => {
    if (stop) request({ do: 'go', timeline: stop.timeline, position: stop.position });
  };
  const next = () => {
    const at = place();
    if (at) goTo(nextStop(data, at));
  };
  const back = () => {
    const at = place();
    if (at) goTo(previousStop(data, at));
  };
  const playOrPause = () => request({ do: state?.playing ? 'pause' : 'play' });

  // The talk starts when the stage first moves
  const started = () => Number(sessionStorage.getItem(startedKey)) || undefined;
  const restartClock = () => sessionStorage.setItem(startedKey, String(Date.now()));
  let first: Position | undefined;
  const watchForStart = (at: Position) => {
    first ??= at;
    const hasMoved = first.timeline !== at.timeline || first.position !== at.position;
    if (hasMoved && started() === undefined) restartClock();
  };

  const isClocked = (uri: string) =>
    data.timelines.find(timeline => timeline.uri === uri)?.clocked ?? true;

  const buttons = data.stops.map(stop => {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.lang = data.language;
    name.textContent = stop.name;
    button.append(name);
    if (isClocked(stop.timeline)) {
      const time = document.createElement('span');
      time.className = 'time';
      time.textContent = clockText(stop.position);
      button.append(' ', time);
    }
    button.addEventListener('click', () => goTo(stop));
    return { stop, button };
  });
  const isSeveral = new Set(data.stops.map(({ timeline }) => timeline)).size > 1;
  for (const { uri } of data.timelines) {
    const own = buttons.filter(({ stop }) => stop.timeline === uri);
    if (own.length === 0) continue;
    if (isSeveral) {
      const heading = document.createElement('h3');
      heading.lang = data.language;
      heading.textContent = uri;
      element('stops').append(heading);
    }
    const list = document.createElement('ol');
    for (const { button } of own) {
      const item = document.createElement('li');
      item.append(button);
      list.append(item);
    }
    element('stops').append(list);
  }
  element('no-stops').hidden = data.stops.length > 0;

  const statusText = (): string => {
    if (location.protocol === 'file:') {
      return 'A browser does not run a presentation from disk. Put this folder on a web server.';
    }
    if (!state) return 'The stage is not open yet.';
    if (!isAnswering()) {
      return 'The stage does not answer. Is its window still open?';
    }
    if (state.problem) return PROBLEMS[state.problem];
    if (!state.visible) {
      return 'The stage is hidden behind another window or tab, so it stands still. Bring it to the front.';
    }
    if (state.ended) return 'The stage is at the end.';
    if (!isClocked(state.timeline)) return 'The stage is on.';
    return state.playing ? 'The stage plays.' : 'The stage is paused.';
  };

  const show = () => {
    const at = place();
    const isOn = isAnswering();
    setText('status', statusText());
    element('status').classList.toggle(
      'warning',
      location.protocol === 'file:' ||
        (state !== undefined && (!isOn || !state.visible || state.problem !== undefined))
    );
    element('open-stage').hidden = isOn || isRemote;

    const stop = at && currentStop(data, at);
    const following = at && nextStop(data, at);
    setText('current', stop?.name ?? (at ? 'Before the first stop' : ''));
    setText('note', (at && currentNote(data, at)?.text) ?? '');
    const isEmpty = at !== undefined && currentNote(data, at) === undefined;
    element('no-note').hidden = !isEmpty || data.notes.length === 0;
    element('no-notes').hidden = data.notes.length > 0;
    const later = at && nextNote(data, at);
    setText('next-stop', following?.name ?? 'Nothing: this is the last stop');
    element('coming').hidden = !at || data.stops.length === 0;
    element('later').hidden = !later;
    setText('next-note', later?.text ?? '');

    const isTimed = at !== undefined && isClocked(at.timeline);
    const left =
      isTimed && state?.duration !== undefined && at.timeline === state.timeline
        ? state.duration - at.position
        : undefined;
    element('left-row').hidden = left === undefined;
    setText('left', left === undefined ? '' : clockText(Math.ceil(left)));
    const until =
      isTimed && following?.timeline === at.timeline ? following.position - at.position : undefined;
    setText('until', until === undefined ? '' : ` in ${clockText(Math.ceil(until))}`);

    for (const { stop: candidate, button } of buttons) {
      if (candidate === stop) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.setAttribute('aria-disabled', String(!isOn));
    }
    // Not `disabled`: that takes the focus away from who just pressed it
    const isEnabled = (id: string, enabled: boolean) =>
      element(id).setAttribute('aria-disabled', String(!enabled));
    isEnabled('back', isOn && at !== undefined && previousStop(data, at) !== undefined);
    isEnabled('next', isOn && following !== undefined);
    isEnabled('play', isOn);
    element('play').hidden = state !== undefined && !isClocked(state.timeline);
    setText('play', state?.playing ? 'Pause' : state?.ended ? 'Play again' : 'Play');
  };

  const showClocks = () => {
    const since = started();
    setText('elapsed', since === undefined ? '0:00' : clockText((Date.now() - since) / 1000));
    setText('now', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  };

  channel.onmessage = ({ data: message }: MessageEvent<StageState>) => {
    if (message.type !== 'stage') return;
    // With two stages open: the one it had, as long as that one answers
    if (state && message.stage !== state.stage && isAnswering()) return;
    // The stage has a newer build: this page too, once. The stage may be the older one
    if (message.version !== version && sessionStorage.getItem(reloadedKey) !== message.version) {
      sessionStorage.setItem(reloadedKey, message.version);
      location.reload();
      return;
    }
    state = message;
    unanswered = 0;
    if (
      pending &&
      (message.handled === pending.id || Date.now() - pending.since > MAX_PENDING_MS)
    ) {
      pending = undefined;
    }
    watchForStart(message);
    show();
  };

  element('back').addEventListener('click', back);
  element('next').addEventListener('click', next);
  element('play').addEventListener('click', playOrPause);
  element('restart-clock').addEventListener('click', () => {
    restartClock();
    showClocks();
  });
  element('open-stage').addEventListener('click', () => {
    // A window, not a tab: a tab would be hidden behind this page or in front of it
    window.open(
      element('open-stage').dataset.stage,
      'eligian-stage',
      'popup,width=1280,height=720'
    );
  });
  // The arrow keys, and Page Up and Page Down, which a presenter's remote sends
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const isOnButton = event.target instanceof HTMLButtonElement;
    const run =
      event.key === 'ArrowRight' || event.key === 'PageDown'
        ? next
        : event.key === 'ArrowLeft' || event.key === 'PageUp'
          ? back
          : event.key === ' ' && !isOnButton
            ? playOrPause
            : undefined;
    if (!run) return;
    event.preventDefault();
    run();
  });

  const ask = () => {
    unanswered++;
    const message: SpeakerMessage = { type: 'ask' };
    channel.postMessage(message);
    if (unanswered === MAX_UNANSWERED) {
      pending = undefined;
      show();
    }
    showClocks();
  };
  ask();
  show();
  setInterval(ask, ASK_MS);
}

const { data, version } = JSON.parse(element('speaker-data').textContent ?? '');
startSpeakerView(data, version);
