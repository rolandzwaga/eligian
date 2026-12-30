/**
 * The page's time during `eligian render` (spec 063): it stands still, and `step` moves it.
 *
 * Installed before any script of the page. It replaces what a page can read the time from or wait
 * with: `performance.now`, `Date`, `requestAnimationFrame`, the timers, idle callbacks and
 * `document.timeline.currentTime`. The browser runs CSS animations, transitions and the animations
 * inside an SVG itself; those are held, and moved along with every step.
 *
 * What comes over the network does take real time: a step waits until it is there.
 */

export interface RenderClock {
  /** The time of the page, in milliseconds */
  readonly now: () => number;
  /** Runs all that is due up to `time`, then the animation frames, and moves the animations along */
  readonly step: (time: number) => Promise<void>;
  /** The time of the first timer that waits; undefined without one */
  readonly nextTimer: () => number | undefined;
  /** Something keeps time of its own, or did not finish: for the user */
  readonly notes: ReadonlySet<string>;
  readonly note: (text: string) => void;
  /** A step does not go on while `loading` gives something, at most 10 seconds for each thing */
  readonly waitFor: (loading: () => readonly object[]) => void;
  /** Runs in every step, when its time is reached and before the animation frames */
  readonly beforeFrames: (callback: () => Promise<void>) => void;
  /** Waits in real time */
  readonly delay: (ms: number) => Promise<void>;
  /** The real time, in milliseconds */
  readonly realNow: () => number;
}

interface Timer {
  at: number;
  /** The interval; undefined for a timeout */
  readonly every?: number;
  readonly level: number;
  readonly run: () => void;
}

/** A browser holds timers that set each other to 4 ms, after five of them */
const NESTED_LEVEL = 5;
export const NESTED_MS = 4;
/** After so many timers at one moment a timer cannot do without that wait: the time has to go on */
const TIMERS_AT_ONCE = 200;
/** How long a step waits for what is still loading */
const LOADING_LIMIT_MS = 10_000;

const SVG_ANIMATIONS = 'animate, animateMotion, animateTransform, set';

type Page = Window & typeof globalThis;

export function installClock(page: Page, loadingLimit = LOADING_LIMIT_MS): RenderClock {
  const { document, performance } = page;
  let now = 0;
  let nextId = 1;
  /** How deep the timer that runs now is nested in other timers */
  let level = 0;
  /** How many timers have run since the time last moved */
  let ranNow = 0;
  const timers = new Map<number, Timer>();
  const frames = new Map<number, FrameRequestCallback>();
  const notes = new Set<string>();

  const realNow = performance.now.bind(performance);
  const realTimeout = page.setTimeout.bind(page);
  const delay = (ms: number) => new Promise<void>(resolve => void realTimeout(resolve, ms));

  /** A task of its own: every promise that can go on has done so */
  const settle = () =>
    new Promise<void>(resolve => {
      const channel = new page.MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(0);
    });

  /** An error of a callback goes to `window.onerror`, and the next callback runs */
  const guarded = (callback: () => void) => {
    try {
      callback();
    } catch (error) {
      page.reportError(error);
    }
  };

  // ---- What the page reads the time from ----

  const RealDate = page.Date;
  const startedAt = RealDate.now();
  const today = () => startedAt + Math.floor(now);
  page.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length > 0 ? args : [today()], newTarget),
    apply: () => new RealDate(today()).toString(),
    get: (target, key) => (key === 'now' ? today : Reflect.get(target, key)),
  });
  Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
  if (document.timeline) {
    Object.defineProperty(document.timeline, 'currentTime', { configurable: true, get: () => now });
  }

  // ---- What the page waits with ----

  const addTimer = (repeat: boolean) =>
    ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
      const nested = level + 1;
      const wait = Math.max(
        Number(ms) || 0,
        nested > NESTED_LEVEL || ranNow > TIMERS_AT_ONCE ? NESTED_MS : 0
      );
      const run =
        typeof handler === 'function'
          ? () => handler(...args)
          : // A text as handler is code, as in the browser
            () => void page.eval(handler);
      const every = repeat ? Math.max(wait, 1) : undefined;
      timers.set(nextId, { at: now + (every ?? wait), every, level: nested, run });
      return nextId++;
    }) as typeof page.setTimeout & typeof page.setInterval;
  const removeTimer = (id?: unknown) => void timers.delete(Number(id));
  page.setTimeout = addTimer(false);
  page.setInterval = addTimer(true);
  page.clearTimeout = removeTimer;
  page.clearInterval = removeTimer;

  page.requestAnimationFrame = callback => {
    frames.set(nextId, callback);
    return nextId++;
  };
  page.cancelAnimationFrame = id => void frames.delete(id);

  page.requestIdleCallback = callback =>
    page.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 50 }), 1);
  page.cancelIdleCallback = removeTimer;

  // ---- What takes real time ----

  const requests = new Set<object>();
  const others: (() => readonly object[])[] = [];
  /** What took too long: nothing waits for it again */
  const givenUp = new WeakSet<object>();
  const realFetch = page.fetch?.bind(page);
  if (realFetch) {
    page.fetch = async (...args) => {
      const request = {};
      requests.add(request);
      try {
        const response = await realFetch(...args);
        // With its body: the page reads that next
        await response.clone().arrayBuffer();
        return response;
      } finally {
        requests.delete(request);
      }
    };
  }
  const { send } = page.XMLHttpRequest.prototype;
  page.XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body) {
    requests.add(this);
    this.addEventListener('loadend', () => requests.delete(this), { once: true });
    send.call(this, body);
  };

  const loading = () =>
    [
      ...requests,
      ...others.flatMap(other => other()),
      ...(document.fonts?.status === 'loading' ? [document.fonts] : []),
      ...[...document.images].filter(
        ({ complete, loading, src }) => !complete && loading !== 'lazy' && !!src
      ),
    ].filter(thing => !givenUp.has(thing));

  const loaded = async () => {
    const limit = realNow() + loadingLimit;
    for (;;) {
      const things = loading();
      if (things.length === 0) return;
      if (realNow() >= limit) {
        notes.add('something did not finish loading within 10 seconds, and may be missing');
        for (const thing of things) givenUp.add(thing);
        return;
      }
      await delay(5);
    }
  };

  // ---- What keeps time of its own ----

  const noteUse = (name: 'Worker' | 'AudioContext', note: string) => {
    const Real = page[name] as (new (...args: never[]) => object) | undefined;
    if (!Real) return;
    Object.defineProperty(page, name, {
      configurable: true,
      writable: true,
      value: new Proxy(Real, {
        construct(target, args, newTarget) {
          notes.add(note);
          return Reflect.construct(target, args, newTarget);
        },
      }),
    });
  };
  noteUse('Worker', 'a web worker keeps time of its own, so what it moves may be uneven');
  noteUse('AudioContext', 'sound made with Web Audio is not in the video');

  const lookForOwnTime = () => {
    if (document.querySelector('iframe')) {
      notes.add('the time inside an <iframe> does not stand still, so it may move unevenly');
    }
    if ([...document.images].some(({ src }) => /^data:image\/gif|\.gif($|[?#])/i.test(src))) {
      notes.add('an animated GIF keeps time of its own, so it may move unevenly');
    }
  };

  // ---- The animations of the browser ----

  /** The speed each animation had before it was held */
  const animations = new Map<Animation, number>();
  const pictures = new Map<SVGSVGElement, number>();
  let animatedAt = 0;

  /**
   * An animation is held by its speed, 0, and not with `pause()`: then `animation-play-state` and a
   * pause by the page still work.
   */
  const animate = () => {
    const passed = now - animatedAt;
    animatedAt = now;
    for (const [animation, speed] of animations) {
      if (animation.playState === 'idle' || animation.playState === 'finished') {
        animations.delete(animation);
      } else if (animation.playState === 'running') {
        const time = Number(animation.currentTime ?? 0) + passed * speed;
        const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
        if (speed > 0 ? time < end : time > 0) {
          animation.currentTime = time;
        } else {
          animations.delete(animation);
          animation.playbackRate = speed;
          animation.finish();
        }
      }
    }
    for (const animation of document.getAnimations?.() ?? []) {
      // One that follows the scroll position does not follow the time
      if (animations.has(animation) || animation.timeline !== document.timeline) continue;
      if (animation.playState === 'finished' || animation.playbackRate === 0) continue;
      const start = animation.pending ? (animation.currentTime ?? 0) : 0;
      animations.set(animation, animation.playbackRate);
      animation.playbackRate = 0;
      animation.currentTime = start;
    }
    for (const picture of document.querySelectorAll('svg')) {
      if (picture.ownerSVGElement || !picture.querySelector(SVG_ANIMATIONS)) continue;
      if (!pictures.has(picture)) {
        pictures.set(picture, now);
        picture.pauseAnimations();
      }
      picture.setCurrentTime((now - pictures.get(picture)!) / 1000);
    }
  };

  // ---- A step ----

  const early: (() => Promise<void>)[] = [];

  const firstTimer = () => {
    let first: [number, Timer] | undefined;
    for (const entry of timers) if (!first || entry[1].at < first[1].at) first = entry;
    return first;
  };

  const runTimers = async (until: number) => {
    for (;;) {
      const [id, timer] = firstTimer() ?? [];
      if (id === undefined || !timer || timer.at > until) {
        if (loading().length === 0) return;
        // What arrives can set a timer that is due
        await loaded();
        await settle();
        continue;
      }
      if (timer.at > now) {
        now = timer.at;
        ranNow = 0;
      }
      ranNow++;
      if (timer.every === undefined) timers.delete(id);
      else timer.at += timer.every;
      level = timer.level;
      guarded(timer.run);
      level = 0;
      await settle();
    }
  };

  return {
    now: () => now,
    nextTimer: () => firstTimer()?.[1].at,
    notes,
    note: text => void notes.add(text),
    waitFor: other => void others.push(other),
    beforeFrames: callback => void early.push(callback),
    delay,
    realNow,
    step: async time => {
      await settle();
      await runTimers(time);
      if (time > now) {
        now = time;
        ranNow = 0;
      }
      for (const callback of early) await callback();
      await settle();
      // A frame asked for by one of these belongs to the next step; one cancelled by them is gone
      for (const id of [...frames.keys()]) {
        const callback = frames.get(id);
        if (callback && frames.delete(id)) guarded(() => callback(now));
      }
      await settle();
      await loaded();
      animate();
      lookForOwnTime();
    },
  };
}
