/** The frame with the presentation and the controls under it, and the frame of a second program */
import {
  fillPicker,
  languageOptions,
  showPlayhead,
  timelineOptions,
} from '../../../extension/media/preview-controls.js';
import type { FromFrame, MovedBy, ToFrame } from '../frame-protocol.js';
import type { FromWorker } from '../protocol.js';
import { openFrame } from './frames.js';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** What to do when the clock does not move the presentation */
const HINTS: Readonly<Record<MovedBy, string>> = {
  clock: '',
  scroll: 'Scroll in the presentation',
  keys: 'Click the presentation, then use the arrow keys',
};

type FrameError = Extract<FromFrame, { type: 'error' }>;

/** What the worker makes of a program that has no errors */
export type Ready = Required<Pick<FromWorker, 'compiled' | 'css'>> & Pick<FromWorker, 'host'>;

export interface Screen {
  readonly show: (ready: Ready) => void;
  readonly setCss: (css: readonly string[]) => void;
}

export interface Presentation extends Screen {
  /** The program that plays beside it; without one its frame stays empty */
  readonly second: Screen;
  /** Pauses it while it is out of sight; `resume` goes on if it was playing */
  readonly hold: () => void;
  readonly resume: () => void;
}

const screenOf = (send: (message: ToFrame) => void): Screen => ({
  show: ({ compiled, css, host }) => send({ type: 'show', compiled, css, host }),
  setCss: css => send({ type: 'css', css }),
});

interface PresentationOptions {
  /** The address of the folder with the scripts */
  readonly folder: string;
  readonly hasSecond: boolean;
  readonly onError: (error: FrameError, isSecond: boolean) => void;
}

export function openPresentation({
  folder,
  hasSecond,
  onError,
}: PresentationOptions): Presentation {
  const play = element<HTMLButtonElement>('play');
  const scrubber = element<HTMLInputElement>('scrubber');
  const time = element('time');
  const hint = element('hint');
  const timelines = element<HTMLSelectElement>('timelines');
  const languages = element<HTMLSelectElement>('languages');
  let isPlaying = false;
  let isHeld = false;

  const send = openFrame(element('presentation'), folder, {
    error: error => onError(error, false),
    relay: message => sendSecond(message),
    state: data => {
      isPlaying = data.playing;
      play.textContent = isPlaying ? 'Pause' : 'Play';
      play.hidden = data.movedBy !== 'clock';
      hint.textContent = HINTS[data.movedBy];
      timelines.value = data.timeline;
      showPlayhead(scrubber, time, data.position, data.duration);
    },
  });
  const other = element<HTMLIFrameElement>('second');
  other.hidden = !hasSecond;
  const sendSecond: (message: ToFrame) => void = hasSecond
    ? openFrame(other, folder, {
        error: error => onError(error, true),
        relay: send,
        state: () => {},
      })
    : () => {};

  play.addEventListener('click', () => send({ type: isPlaying ? 'pause' : 'play' }));
  scrubber.addEventListener('input', () =>
    send({ type: 'seek', position: scrubber.valueAsNumber })
  );
  timelines.addEventListener('change', () => send({ type: 'timeline', uri: timelines.value }));
  languages.addEventListener('change', () => send({ type: 'language', code: languages.value }));

  const screen = screenOf(send);
  return {
    show: ready => {
      const { config } = ready.compiled;
      fillPicker(timelines, timelineOptions(config), timelines.value || undefined);
      const picked = languages.value || config.language;
      fillPicker(languages, languageOptions(config), picked);
      screen.show(ready);
    },
    setCss: screen.setCss,
    second: screenOf(sendSecond),
    hold: () => {
      if (!isPlaying) return;
      isHeld = true;
      send({ type: 'pause' });
    },
    resume: () => {
      if (isHeld) send({ type: 'play' });
      isHeld = false;
    },
  };
}
