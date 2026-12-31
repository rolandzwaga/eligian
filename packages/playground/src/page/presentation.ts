/** The frame with the presentation, and the controls under it */
import {
  fillPicker,
  languageOptions,
  showPlayhead,
  timelineOptions,
} from '../../../extension/media/preview-controls.js';
import type { FromFrame, MovedBy, ToFrame } from '../frame-protocol.js';
import type { Compiled } from '../protocol.js';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** What to do when the clock does not move the presentation */
const HINTS: Readonly<Record<MovedBy, string>> = {
  clock: '',
  scroll: 'Scroll in the presentation',
  keys: 'Click the presentation, then use the arrow keys',
};

type FrameError = Extract<FromFrame, { type: 'error' }>;

export interface Presentation {
  readonly show: (compiled: Compiled, css: readonly string[]) => void;
  readonly setCss: (css: readonly string[]) => void;
  /** Pauses it while it is out of sight; `resume` goes on if it was playing */
  readonly hold: () => void;
  readonly resume: () => void;
}

/** @param folder the address of the folder with the scripts */
export function openPresentation(
  folder: string,
  onError: (error: FrameError) => void
): Presentation {
  const frame = element<HTMLIFrameElement>('presentation');
  const play = element<HTMLButtonElement>('play');
  const scrubber = element<HTMLInputElement>('scrubber');
  const time = element('time');
  const hint = element('hint');
  const timelines = element<HTMLSelectElement>('timelines');
  const languages = element<HTMLSelectElement>('languages');
  let isPlaying = false;
  let isHeld = false;

  const send = (message: ToFrame) => frame.contentWindow?.postMessage(message, '*');
  let ready: () => void;
  const isReady = new Promise<void>(done => {
    ready = done;
  });

  addEventListener('message', ({ source, data }: MessageEvent<FromFrame>) => {
    if (source !== frame.contentWindow) return;
    switch (data.type) {
      case 'ready':
        return ready();
      case 'error':
        return onError(data);
      case 'state':
        isPlaying = data.playing;
        play.textContent = isPlaying ? 'Pause' : 'Play';
        play.hidden = data.movedBy !== 'clock';
        hint.textContent = HINTS[data.movedBy];
        timelines.value = data.timeline;
        showPlayhead(scrubber, time, data.position, data.duration);
    }
  });
  play.addEventListener('click', () => send({ type: isPlaying ? 'pause' : 'play' }));
  scrubber.addEventListener('input', () =>
    send({ type: 'seek', position: scrubber.valueAsNumber })
  );
  timelines.addEventListener('change', () => send({ type: 'timeline', uri: timelines.value }));
  languages.addEventListener('change', () => send({ type: 'language', code: languages.value }));

  // An example uses the fonts of the website
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>The presentation</title>
<link rel="stylesheet" href="${folder}fonts.css"></head>
<body><div id="eligius-container"></div><script src="${folder}frame.js"></script></body></html>`;

  return {
    show: (compiled, css) => {
      fillPicker(timelines, timelineOptions(compiled.config), timelines.value || undefined);
      const picked = languages.value || compiled.config.language;
      fillPicker(languages, languageOptions(compiled.config), picked);
      void isReady.then(() => send({ type: 'show', compiled, css }));
    },
    setCss: css => void isReady.then(() => send({ type: 'css', css })),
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
