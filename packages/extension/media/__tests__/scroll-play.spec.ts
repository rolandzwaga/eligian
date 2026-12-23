/**
 * Playing a scroll timeline in the preview: Play scrolls its container.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createScrollPlayer } from '../scroll-play.js';

/** A container with fixed scroll metrics (jsdom does no layout). */
function scroller(scrollHeight = 1100, clientHeight = 100): Element {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight });
  el.scrollTo = ((options: ScrollToOptions) => {
    el.scrollTop = options.top ?? 0;
  }) as Element['scrollTo'];
  return el;
}

const player = (container: Element | undefined, loops = false) =>
  createScrollPlayer({ container: () => container, duration: () => 10, loops: () => loops });

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('createScrollPlayer', () => {
  test('scrolls one second of the timeline per second and stops at the end', () => {
    const el = scroller();
    const scroll = player(el);
    scroll.play();
    vi.advanceTimersByTime(2000);
    // 1000px for 10s
    expect(el.scrollTop).toBeGreaterThan(190);
    expect(el.scrollTop).toBeLessThan(201);
    vi.advanceTimersByTime(9000);
    expect(el.scrollTop).toBe(1000);
    expect(scroll.playing).toBe(false);
  });

  test('stop holds the position, play goes on from there', () => {
    const el = scroller();
    const scroll = player(el);
    scroll.play();
    vi.advanceTimersByTime(1000);
    scroll.stop();
    const held = el.scrollTop;
    vi.advanceTimersByTime(1000);
    expect(el.scrollTop).toBe(held);
    scroll.play();
    vi.advanceTimersByTime(1000);
    expect(el.scrollTop).toBeGreaterThan(held + 90);
  });

  test('goes on from a seek made while it plays', () => {
    const el = scroller();
    const scroll = player(el);
    scroll.play();
    vi.advanceTimersByTime(500);
    el.scrollTop = 700;
    vi.advanceTimersByTime(1000);
    expect(el.scrollTop).toBeGreaterThan(780);
    expect(el.scrollTop).toBeLessThan(820);
  });

  test('plays again from the start at the end', () => {
    const el = scroller();
    el.scrollTop = 1000;
    player(el).play();
    vi.advanceTimersByTime(1000);
    expect(el.scrollTop).toBeLessThan(101);
  });

  test('a looping timeline goes on after the engine scrolled back', () => {
    const el = scroller();
    const scroll = player(el, true);
    el.scrollTop = 950;
    scroll.play();
    vi.advanceTimersByTime(1000);
    expect(scroll.playing).toBe(true);
    el.scrollTop = 0;
    vi.advanceTimersByTime(1000);
    expect(el.scrollTop).toBeGreaterThan(80);
    expect(el.scrollTop).toBeLessThan(111);
  });

  test('does nothing without a container that can scroll', () => {
    for (const container of [undefined, scroller(100, 100)]) {
      const scroll = player(container);
      scroll.play();
      expect(scroll.playing).toBe(false);
    }
  });
});
