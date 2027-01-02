/** The page's time during `eligian render` (spec 063): it moves only with `step`. */
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installClock } from '../render/page/clock.js';

type Page = Window & typeof globalThis;
let dom: JSDOM | undefined;

/** A page of its own, with what jsdom lacks and the clock needs */
function open(html = '', prepare?: (page: Page) => void) {
  dom = new JSDOM(`<body>${html}</body>`, { pretendToBeVisual: true, url: 'http://localhost/' });
  const page = dom.window as unknown as Page;
  Object.assign(page, { MessageChannel, reportError: vi.fn() });
  prepare?.(page);
  return { page, clock: installClock(page) };
}

afterEach(() => dom?.window.close());

describe('the time of the page', () => {
  it('stands still until a step, for every way to read it', async () => {
    const { page, clock } = open();
    const date = page.Date.now();
    await clock.delay(20);
    expect(page.performance.now()).toBe(0);
    expect(page.Date.now()).toBe(date);
    await clock.step(1500);
    expect(page.performance.now()).toBe(1500);
    expect(page.Date.now()).toBe(date + 1500);
    expect(new page.Date().getTime()).toBe(date + 1500);
  });

  it('leaves a date with arguments, and what a Date is, alone', () => {
    const { page } = open();
    expect(new page.Date(2026, 0, 2).getDate()).toBe(2);
    expect(new page.Date()).toBeInstanceOf(page.Date);
    expect(page.Date.UTC(1970, 0, 1)).toBe(0);
    expect(typeof page.Date()).toBe('string');
  });
});

describe('timers', () => {
  it('run in the order of their time, each at its own time', async () => {
    const { page, clock } = open();
    const seen: [string, number][] = [];
    const note = (name: string) => seen.push([name, page.performance.now()]);
    page.setTimeout(note, 30, 'late');
    page.setTimeout(note, 10, 'early');
    page.setInterval(note, 20, 'every 20');
    await clock.step(45);
    expect(seen).toEqual([
      ['early', 10],
      ['every 20', 20],
      ['late', 30],
      ['every 20', 40],
    ]);
  });

  it('run in the same step when a timer or a promise sets them', async () => {
    const { page, clock } = open();
    const seen: number[] = [];
    page.setTimeout(async () => {
      await Promise.resolve();
      page.setTimeout(() => seen.push(page.performance.now()), 5);
    }, 10);
    await clock.step(20);
    expect(seen).toEqual([15]);
  });

  it('do not run once cleared', async () => {
    const { page, clock } = open();
    const callback = vi.fn();
    page.clearTimeout(page.setTimeout(callback, 5));
    page.clearInterval(page.setInterval(callback, 5));
    await clock.step(20);
    expect(callback).not.toHaveBeenCalled();
  });

  it('that set each other without a wait come to an end, as in a browser', async () => {
    const { page, clock } = open();
    let count = 0;
    const again = () => {
      count++;
      page.setTimeout(again, 0);
    };
    page.setTimeout(again, 0);
    await clock.step(100);
    // Five without a wait, then one every 4 ms
    expect(count).toBeGreaterThan(25);
    expect(count).toBeLessThan(35);
  });

  it('end when a promise between them hides that they set each other', async () => {
    const { page, clock } = open();
    let ready = false;
    const wait = async () => {
      while (page.performance.now() < 200) {
        await new Promise(resolve => page.setTimeout(resolve, 0));
      }
      ready = true;
    };
    void wait();
    await clock.step(100);
    expect(ready).toBe(false);
    await clock.step(300);
    expect(ready).toBe(true);
  });

  it('go on after one that fails, and the page hears of the error', async () => {
    const { page, clock } = open();
    const after = vi.fn();
    const error = new Error('broken');
    page.setTimeout(() => {
      throw error;
    }, 1);
    page.setTimeout(after, 2);
    await clock.step(5);
    expect(page.reportError).toHaveBeenCalledWith(error);
    expect(after).toHaveBeenCalledOnce();
  });
});

describe('animation frames', () => {
  it('run once per step, with the time of the step', async () => {
    const { page, clock } = open();
    const times: number[] = [];
    const draw = (time: number) => {
      times.push(time);
      page.requestAnimationFrame(draw);
    };
    page.requestAnimationFrame(draw);
    for (const time of [0, 40, 80]) await clock.step(time);
    expect(times).toEqual([0, 40, 80]);
  });

  it('do not run when an earlier one of the same step cancels them', async () => {
    const { page, clock } = open();
    const second = vi.fn();
    let id = 0;
    page.requestAnimationFrame(() => page.cancelAnimationFrame(id));
    id = page.requestAnimationFrame(second);
    await clock.step(16);
    expect(second).not.toHaveBeenCalled();
  });

  it('come after the timers of the step', async () => {
    const { page, clock } = open();
    const seen: string[] = [];
    page.requestAnimationFrame(() => seen.push('frame'));
    page.setTimeout(() => seen.push('timer'), 10);
    await clock.step(16);
    expect(seen).toEqual(['timer', 'frame']);
  });
});

describe('what comes over the network', () => {
  it('is waited for, and its timers belong to the step', async () => {
    let arrive: (response: Response) => void = () => {};
    const { page, clock } = open('', page => {
      page.fetch = () =>
        new Promise(resolve => {
          arrive = resolve;
        });
    });
    const seen: string[] = [];
    void page
      .fetch('/data')
      .then(response => response.text())
      .then(text => page.setTimeout(() => seen.push(text), 0));
    setTimeout(() => arrive(new Response('here')), 30);
    await clock.step(10);
    expect(seen).toEqual(['here']);
    expect(page.performance.now()).toBe(10);
  });
});

/** An animation of the browser, as far as the clock uses one */
function fakeAnimation(page: Page, end: number, state: Partial<Animation> = {}) {
  const animation = {
    playState: 'running',
    playbackRate: 1,
    currentTime: 0,
    pending: true,
    timeline: page.document.timeline,
    effect: { getComputedTiming: () => ({ endTime: end }) },
    finish: vi.fn(() => {
      animation.playState = 'finished';
    }),
    ...state,
  };
  return animation;
}

function withAnimations(...ends: { end: number; state?: Partial<Animation> }[]) {
  const { page, clock } = open('', page => {
    Object.defineProperty(page.document, 'timeline', { value: {} });
  });
  const animations = ends.map(({ end, state }) => fakeAnimation(page, end, state));
  page.document.getAnimations = () => animations as unknown as Animation[];
  return { page, clock, animations };
}

describe('CSS animations and transitions', () => {
  it('are held, and move with the steps from the one in which they appear', async () => {
    const { clock, animations } = withAnimations({ end: 300 });
    await clock.step(1000);
    expect(animations[0]).toMatchObject({ playbackRate: 0, currentTime: 0 });
    await clock.step(1100);
    expect(animations[0].currentTime).toBe(100);
  });

  it('are held while a step waits for something to load', async () => {
    const { clock, animations } = withAnimations({ end: 300 });
    const waits = [{}];
    clock.waitFor(() => waits);
    const step = clock.step(0);
    await vi.waitFor(() => expect(animations[0].playbackRate).toBe(0));
    waits.pop();
    await step;
    expect(animations[0].currentTime).toBe(0);
  });

  it('finish at their end, at the speed they had', async () => {
    const { clock, animations } = withAnimations({ end: 300, state: { playbackRate: 2 } });
    await clock.step(0);
    await clock.step(100);
    expect(animations[0].currentTime).toBe(200);
    expect(animations[0].finish).not.toHaveBeenCalled();
    await clock.step(150);
    expect(animations[0].finish).toHaveBeenCalledOnce();
    expect(animations[0].playbackRate).toBe(2);
  });

  it('stay where they are while the page has paused them', async () => {
    const { clock, animations } = withAnimations({ end: 300 });
    await clock.step(0);
    animations[0].playState = 'paused';
    await clock.step(100);
    expect(animations[0].currentTime).toBe(0);
    animations[0].playState = 'running';
    await clock.step(150);
    expect(animations[0].currentTime).toBe(50);
  });

  it('are left alone when they follow the scroll position', async () => {
    const { clock, animations } = withAnimations({
      end: 300,
      state: { timeline: {} as AnimationTimeline },
    });
    await clock.step(100);
    expect(animations[0].playbackRate).toBe(1);
  });

  it('inside an SVG move with the steps too', async () => {
    const { page, clock } = open('<svg><circle><animate attributeName="r"/></circle></svg>');
    const svg = page.document.querySelector('svg')!;
    Object.assign(svg, { pauseAnimations: vi.fn(), setCurrentTime: vi.fn() });
    await clock.step(500);
    await clock.step(1500);
    expect(svg.pauseAnimations).toHaveBeenCalledOnce();
    expect(vi.mocked(svg.setCurrentTime).mock.calls).toEqual([[0], [1]]);
  });
});

describe('what keeps time of its own', () => {
  it('is noted: a worker, Web Audio, an iframe, a GIF', async () => {
    const { page, clock } = open('<iframe></iframe><img src="data:image/gif;base64,R0">', page => {
      Object.assign(page, { Worker: class {}, AudioContext: class {} });
      Object.defineProperty(page.HTMLImageElement.prototype, 'complete', { value: true });
    });
    new page.Worker('x.js');
    new page.AudioContext();
    await clock.step(0);
    expect([...clock.notes].join('\n')).toMatch(/worker[\s\S]*Web Audio[\s\S]*iframe[\s\S]*GIF/);
  });

  it('is not noted when the page has none', async () => {
    const { clock } = open('<p>text</p>');
    await clock.step(0);
    expect([...clock.notes]).toEqual([]);
  });
});
