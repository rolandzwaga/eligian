/**
 * Video and sound during `eligian render` (spec 063). A media element has a clock of its own, which
 * `clock.ts` cannot hold: so it never really plays. `play()` only notes that it does, its position
 * follows from the time of the page, and with every step a video is put at that position.
 *
 * What would have been heard is kept as clips; `sound.ts` makes the sound track of them.
 */
import type { RenderClock } from './clock.js';

/** A stretch of a file that was heard without a jump. Times in seconds of the page. */
export interface SoundClip {
  src: string;
  readonly start: number;
  /** Undefined while it goes on */
  end?: number;
  /** The position in the file at `start` */
  readonly from: number;
  readonly rate: number;
  /** Loudness, from 0 to 1, at moments in time; in a line from one to the next */
  readonly gains: [time: number, gain: number][];
}

export interface MediaClock {
  /** What is heard from `from` up to `to` */
  readonly sounds: (from: number, to: number) => SoundClip[];
  /** The files of the media elements in the page */
  readonly sources: () => string[];
}

interface State {
  /** Empty until the browser has chosen one of the `<source>` elements */
  file: string;
  playing: boolean;
  /** Where it was at `since` */
  position: number;
  since: number;
  clip?: SoundClip;
  /** An element that leaves the document stops */
  connected: boolean;
  sampledAt: number;
}

type Page = Window & typeof globalThis;

// Of HTMLMediaElement: `networkState` and `readyState`
const NETWORK_EMPTY = 0;
const NETWORK_NO_SOURCE = 3;
const HAVE_FUTURE_DATA = 3;
/** Past the start of a frame of the video, so that rounding does not show the one before it */
const INTO_FRAME_S = 0.0001;

export function installMedia(page: Page, clock: RenderClock): MediaClock {
  const prototype = page.HTMLMediaElement.prototype;
  const real = {
    currentTime: Object.getOwnPropertyDescriptor(prototype, 'currentTime')!,
    playbackRate: Object.getOwnPropertyDescriptor(prototype, 'playbackRate')!,
    pause: prototype.pause,
    load: prototype.load,
  };
  const states = new Map<HTMLMediaElement, State>();
  const clips: SoundClip[] = [];
  const seconds = () => clock.now() / 1000;

  const emit = (media: HTMLMediaElement, ...types: string[]) => {
    for (const type of types) media.dispatchEvent(new page.Event(type));
  };

  /** `currentSrc` is set later than `src`, and `new Audio(file).play()` does not wait for it */
  const fileOf = (media: HTMLMediaElement) => media.src || media.currentSrc;

  const loudness = (media: HTMLMediaElement) => (media.muted ? 0 : media.volume);

  const positionOf = (media: HTMLMediaElement, state: State) => {
    if (!state.playing) return state.position;
    const position = state.position + (seconds() - state.since) * media.playbackRate;
    return Math.min(position, media.duration || Number.POSITIVE_INFINITY);
  };

  const closeClip = (state: State, end = seconds()) => {
    if (state.clip) state.clip.end = end;
    state.clip = undefined;
  };

  /** From here on the position is counted from `position` */
  const continueFrom = (
    media: HTMLMediaElement,
    state: State,
    position: number,
    at = seconds()
  ) => {
    closeClip(state, at);
    state.position = position;
    state.since = at;
    if (!state.playing) return;
    state.sampledAt = at;
    state.clip = {
      src: state.file,
      start: at,
      from: position,
      rate: media.playbackRate,
      gains: [[at, loudness(media)]],
    };
    clips.push(state.clip);
    if (media.playbackRate !== 1) {
      clock.note('sound that plays at another speed also gets another pitch in the video');
    }
  };

  const stop = (media: HTMLMediaElement, state: State) => {
    const position = positionOf(media, state);
    state.playing = false;
    continueFrom(media, state, position);
  };

  /** From the beginning, as the browser does with a new file */
  const restart = (media: HTMLMediaElement, state: State) => {
    state.playing = false;
    continueFrom(media, state, 0);
    // One with `autoplay` may play already, in real time
    real.pause.call(media);
    if (media.autoplay) void media.play();
  };

  const stateOf = (media: HTMLMediaElement): State => {
    const file = fileOf(media);
    const known = states.get(media);
    if (known) {
      if (known.file === file) return known;
      const chosen = known.file === '';
      known.file = file;
      if (!chosen) restart(media, known);
      else if (known.clip) known.clip.src = file;
      return known;
    }
    const state: State = {
      file,
      playing: false,
      position: real.currentTime.get!.call(media) as number,
      since: seconds(),
      connected: media.isConnected,
      sampledAt: seconds(),
    };
    states.set(media, state);
    // One with `autoplay` may play already, in real time
    real.pause.call(media);
    if (media.autoplay) void media.play();
    return state;
  };

  prototype.play = function (this: HTMLMediaElement) {
    const state = stateOf(this);
    if (!state.playing) {
      const ended = state.position >= this.duration;
      state.playing = true;
      continueFrom(this, state, ended ? 0 : state.position);
      emit(this, 'play', 'playing');
    }
    return Promise.resolve();
  };
  prototype.load = function (this: HTMLMediaElement) {
    const state = stateOf(this);
    real.load.call(this);
    restart(this, state);
  };
  prototype.pause = function (this: HTMLMediaElement) {
    const state = stateOf(this);
    if (!state.playing) return;
    stop(this, state);
    emit(this, 'timeupdate', 'pause');
  };

  const define = (name: string, descriptor: PropertyDescriptor) =>
    Object.defineProperty(prototype, name, { configurable: true, enumerable: true, ...descriptor });
  define('paused', {
    get(this: HTMLMediaElement) {
      return !stateOf(this).playing;
    },
  });
  define('ended', {
    get(this: HTMLMediaElement) {
      const state = stateOf(this);
      return !state.playing && !this.loop && state.position >= this.duration;
    },
  });
  define('currentTime', {
    get(this: HTMLMediaElement) {
      return positionOf(this, stateOf(this));
    },
    set(this: HTMLMediaElement, value: number) {
      const position = Math.max(0, Math.min(value, this.duration || value));
      continueFrom(this, stateOf(this), position);
      real.currentTime.set!.call(this, position);
    },
  });
  define('playbackRate', {
    get: real.playbackRate.get,
    set(this: HTMLMediaElement, value: number) {
      const state = stateOf(this);
      const position = positionOf(this, state);
      real.playbackRate.set!.call(this, value);
      continueFrom(this, state, position);
    },
  });

  /**
   * An element is "idle" already while the start of its file is on the way, so this goes by what it
   * has. One that does not play and is not told to load all (`preload`) only gets its length.
   */
  const isLoading = (media: HTMLMediaElement, { playing }: State) => {
    if (media.seeking) return true;
    const { networkState, preload, readyState } = media;
    if (media.error || networkState === NETWORK_EMPTY || networkState === NETWORK_NO_SOURCE) {
      return false;
    }
    if (playing || preload === 'auto') return readyState < HAVE_FUTURE_DATA;
    return preload !== 'none' && readyState === 0;
  };
  // Without this the clock would move on to the engine's own limit for loading, which is a timer
  clock.waitFor(() =>
    [...states].filter(([media, state]) => isLoading(media, state)).map(([media]) => media)
  );

  /** A video has a picture, and a recording can have captions */
  const canBeSeen = (media: HTMLMediaElement) =>
    ('videoWidth' in media && media.videoWidth !== 0) ||
    (media.readyState > 0 && [...(media.textTracks ?? [])].some(({ mode }) => mode === 'showing'));

  /** Shows the frame and the captions at `position`; for a sound there is nothing to show */
  const show = (media: HTMLMediaElement, position: number) =>
    new Promise<void>(resolve => {
      if (!canBeSeen(media) || media.error) return resolve();
      const done = () => {
        media.removeEventListener('seeked', done);
        media.removeEventListener('error', done);
        resolve();
      };
      media.addEventListener('seeked', done);
      media.addEventListener('error', done);
      real.currentTime.set!.call(media, Math.min(position + INTO_FRAME_S, media.duration));
    });

  const follow = async (media: HTMLMediaElement, state: State) => {
    if (state.connected && !media.isConnected) media.pause();
    state.connected = media.isConnected;
    if (!state.playing) return;

    const now = seconds();
    const gains = state.clip?.gains;
    const gain = loudness(media);
    if (gains && gains[gains.length - 1][1] !== gain) {
      gains.push([state.sampledAt, gains[gains.length - 1][1]], [now, gain]);
    }
    state.sampledAt = now;

    const { duration, playbackRate } = media;
    const past = state.position + (now - state.since) * playbackRate - duration;
    if (!(past >= 0)) {
      await show(media, positionOf(media, state));
      emit(media, 'timeupdate');
      return;
    }
    const endedAt = now - past / playbackRate;
    if (media.loop && duration > 0) {
      continueFrom(media, state, 0, endedAt);
      await show(media, positionOf(media, state));
      emit(media, 'timeupdate');
      return;
    }
    state.playing = false;
    continueFrom(media, state, duration, endedAt);
    await show(media, duration);
    emit(media, 'timeupdate', 'pause', 'ended');
  };

  clock.beforeFrames(async () => {
    for (const media of page.document.querySelectorAll<HTMLMediaElement>('audio, video')) {
      stateOf(media);
    }
    for (const media of [...states.keys()]) await follow(media, stateOf(media));
  });

  return {
    sounds: (from, to) =>
      clips.filter(
        ({ start, end = Number.POSITIVE_INFINITY, gains }) =>
          start < to && end > from && end > start && gains.some(([, gain]) => gain > 0)
      ),
    sources: () => [...states.keys()].map(fileOf).filter(Boolean),
  };
}
