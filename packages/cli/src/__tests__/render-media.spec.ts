/** Video and sound during `eligian render` (spec 063): they follow the time of the page. */
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installClock } from '../render/page/clock.js';
import { installMedia } from '../render/page/media.js';
import { gainAt } from '../render/page/sound.js';

type Page = Window & typeof globalThis;
let dom: JSDOM | undefined;
/** Where the browser has each element, whatever the page reads */
const realPositions = new WeakMap<object, number>();
const realPosition = (media: object): number => realPositions.get(media) ?? 0;

/** A page with one sound of 10 seconds; jsdom has the elements, but loads and plays nothing */
function open({ attributes = '', readyState = 4, loadingLimit = 10_000 } = {}) {
  dom = new JSDOM(`<body><audio src="/a.mp3" ${attributes}></audio></body>`, {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const page = dom.window as unknown as Page;
  Object.assign(page, { MessageChannel, reportError: vi.fn() });
  const loaded = { duration: 10, readyState, networkState: 1, seeking: false };
  const positions = new WeakMap<object, number>();
  const speeds = new WeakMap<object, number>();
  const prototype = page.HTMLMediaElement.prototype;
  for (const name of Object.keys(loaded) as (keyof typeof loaded)[]) {
    Object.defineProperty(prototype, name, { configurable: true, get: () => loaded[name] });
  }
  Object.defineProperties(prototype, {
    // As in a browser: it comes later than `src`
    currentSrc: { configurable: true, get: () => '' },
    currentTime: {
      configurable: true,
      get() {
        return positions.get(this) ?? 0;
      },
      set(this: HTMLMediaElement, value: number) {
        positions.set(this, value);
        realPositions.set(this, value);
        queueMicrotask(() => this.dispatchEvent(new page.Event('seeked')));
      },
    },
    playbackRate: {
      configurable: true,
      get() {
        return speeds.get(this) ?? 1;
      },
      set(value: number) {
        speeds.set(this, value);
      },
    },
    pause: { configurable: true, writable: true, value: () => {} },
    load: { configurable: true, writable: true, value: () => {} },
  });
  const clock = installClock(page, loadingLimit);
  const media = installMedia(page, clock);
  const audio = page.document.querySelector('audio')!;
  const events: string[] = [];
  for (const type of ['play', 'pause', 'ended']) {
    audio.addEventListener(type, () => events.push(type));
  }
  return { clock, media, audio, events, loaded };
}

afterEach(() => dom?.window.close());

describe('a sound that plays', () => {
  it('has its real position moved too when it shows captions (F068)', async () => {
    const real: number[] = [];
    const { audio, clock } = open();
    Object.defineProperty(audio, 'textTracks', { value: [{ mode: 'showing' }] });
    audio.addEventListener('timeupdate', () => real.push(realPosition(audio)));
    await audio.play();
    await clock.step(1000);
    await clock.step(2000);
    expect(real.map(Math.round)).toEqual([1, 2]);
  });

  it('goes along with the steps, and not with the time of the computer', async () => {
    const { audio, clock, events, media } = open();
    await clock.step(1000);
    await audio.play();
    await clock.delay(20);
    expect(audio.currentTime).toBe(0);
    expect(audio.paused).toBe(false);
    await clock.step(3000);
    expect(audio.currentTime).toBe(2);
    audio.pause();
    await clock.step(4000);
    expect(audio.currentTime).toBe(2);
    expect(events).toEqual(['play', 'pause']);
    expect(media.sounds(0, 10)).toMatchObject([{ start: 1, end: 3, from: 0, rate: 1 }]);
    // Only what is heard in the stretch that is asked for
    expect(media.sounds(3, 10)).toEqual([]);
  });

  it('goes on from another position after a jump', async () => {
    const { audio, clock, media } = open();
    await audio.play();
    await clock.step(1000);
    audio.currentTime = 6;
    await clock.step(2000);
    expect(audio.currentTime).toBe(7);
    expect(media.sounds(0, 2)).toMatchObject([
      { start: 0, end: 1, from: 0 },
      { start: 1, from: 6 },
    ]);
  });

  it('ends at its length, between two frames if need be', async () => {
    const { audio, clock, events, media } = open();
    audio.currentTime = 9.5;
    await audio.play();
    await clock.step(400);
    expect(audio.ended).toBe(false);
    await clock.step(800);
    expect(audio.ended).toBe(true);
    expect(events).toEqual(['play', 'pause', 'ended']);
    expect(media.sounds(0, 1)[0].end).toBeCloseTo(0.5);
  });

  it('starts again with loop', async () => {
    const { audio, clock, media } = open({ attributes: 'loop' });
    audio.currentTime = 9.5;
    await audio.play();
    await clock.step(800);
    expect(audio.currentTime).toBeCloseTo(0.3);
    expect(media.sounds(0, 1).map(({ from }) => from)).toEqual([9.5, 0]);
  });

  it('plays by itself with autoplay, and stops when it leaves the page', async () => {
    const { audio, clock, media } = open({ attributes: 'autoplay' });
    await clock.step(0);
    expect(audio.paused).toBe(false);
    await clock.step(1000);
    audio.remove();
    await clock.step(2000);
    expect(audio.paused).toBe(true);
    expect(media.sounds(0, 3)).toMatchObject([{ start: 0 }]);
  });

  it('starts again with another file, also when it plays that at once', async () => {
    const { audio, clock, media } = open();
    await audio.play();
    await clock.step(1000);
    audio.src = '/b.mp3';
    expect(audio.paused).toBe(true);
    await audio.play();
    await clock.step(2000);
    expect(audio.currentTime).toBe(1);
    audio.load();
    expect([audio.paused, audio.currentTime]).toEqual([true, 0]);
    await clock.step(3000);
    expect(media.sounds(0, 3)).toMatchObject([
      { src: 'http://localhost/a.mp3', start: 0, end: 1, from: 0 },
      { src: 'http://localhost/b.mp3', start: 1, end: 2, from: 0 },
    ]);
  });

  it('at another speed is noted, for its pitch', async () => {
    const { audio, clock } = open();
    audio.playbackRate = 2;
    await audio.play();
    await clock.step(1000);
    expect(audio.currentTime).toBe(2);
    expect([...clock.notes].join()).toContain('another pitch');
  });
});

describe('loudness', () => {
  it('follows volume and muted', async () => {
    const { audio, clock, media } = open();
    await audio.play();
    await clock.step(1000);
    audio.volume = 0.5;
    await clock.step(1100);
    audio.muted = true;
    await clock.step(1200);
    const [clip] = media.sounds(0, 2);
    expect([0.5, 1.1, 1.15, 1.2, 5].map(time => gainAt(clip, time))).toEqual([
      1,
      0.5,
      expect.closeTo(0.25),
      0,
      0,
    ]);
  });

  it('of nothing leaves the clip out', async () => {
    const { audio, clock, media } = open({ attributes: 'muted' });
    audio.muted = true;
    await audio.play();
    await clock.step(1000);
    expect(media.sounds(0, 1)).toEqual([]);
  });
});

describe('a sound that loads', () => {
  it('holds the step until it can play', async () => {
    const { audio, clock, loaded } = open({ readyState: 1 });
    await audio.play();
    let stepped = false;
    const step = clock.step(1000).then(() => {
      stepped = true;
    });
    await clock.delay(50);
    expect(stepped).toBe(false);
    loaded.readyState = 4;
    await step;
    expect(audio.currentTime).toBe(1);
  });

  it('is waited for once when it never can', async () => {
    const { audio, clock } = open({ readyState: 1, loadingLimit: 500 });
    await audio.play();
    const started = performance.now();
    await clock.step(1000);
    await clock.step(2000);
    await clock.step(3000);
    // The limit once, and not for every step
    expect(performance.now() - started).toBeLessThan(1000);
    expect([...clock.notes].join()).toContain('did not finish loading');
  });
});
