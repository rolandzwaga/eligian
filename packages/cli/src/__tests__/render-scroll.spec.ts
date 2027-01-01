/** Smooth scrolls in the time of the page. jsdom does not scroll, so the boxes here say how they do. */
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installClock } from '../render/page/clock.js';
import { installScroll } from '../render/page/scroll.js';

type Page = Window & typeof globalThis;
let dom: JSDOM | undefined;

function open(atOnce = false, css = '') {
  dom = new JSDOM(`<style>${css}</style><body><div id="box"></div></body>`, {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const page = dom.window as unknown as Page;
  Object.assign(page, { MessageChannel, reportError: vi.fn() });
  const own = Object.getOwnPropertyDescriptor(page.Element.prototype, 'scrollTop')!;
  page.Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    own.set!.call(this, Math.min((options as ScrollToOptions).top ?? this.scrollTop, 3000));
  };
  const clock = installClock(page);
  installScroll(page, clock, atOnce);
  return { clock, box: page.document.getElementById('box')! };
}

afterEach(() => dom?.window.close());

describe('a smooth scroll', () => {
  it('goes with the steps, and ends at its target', async () => {
    const { clock, box } = open();
    box.scrollTo({ top: 9000, behavior: 'smooth' });
    expect(box.scrollTop).toBe(0);
    await clock.delay(50);
    await clock.step(200);
    // Chrome is at 830 px then, and at 2417 px after 400 ms
    expect(box.scrollTop).toBeGreaterThan(600);
    expect(box.scrollTop).toBeLessThan(1300);
    await clock.step(400);
    expect(box.scrollTop).toBeGreaterThan(2200);
    expect(box.scrollTop).toBeLessThan(2600);
    await clock.step(1000);
    expect(box.scrollTop).toBe(3000);
    box.scrollTop = 5;
    await clock.step(1100);
    expect(box.scrollTop).toBe(5);
  });

  it('follows `scroll-behavior`, also of a call with two numbers', async () => {
    const { clock, box } = open(false, '#box { scroll-behavior: smooth }');
    box.scrollTo(0, 1000);
    expect(box.scrollTop).toBe(0);
    box.scrollTo({ top: 500, behavior: 'instant' });
    expect(box.scrollTop).toBe(500);
    await clock.step(1000);
    expect(box.scrollTop).toBe(500);
  });

  it('follows `scroll-behavior` for an assignment too (F070)', async () => {
    const { clock, box } = open(false, '#box { scroll-behavior: smooth }');
    box.scrollTop = 1000;
    expect(box.scrollTop).toBe(0);
    await clock.step(200);
    expect(box.scrollTop).toBeGreaterThan(0);
    expect(box.scrollTop).toBeLessThan(1000);
    await clock.step(1000);
    expect(box.scrollTop).toBe(1000);
  });

  it('takes no time when nothing should move', () => {
    const { box } = open(true);
    box.scrollTo({ top: 1000, behavior: 'smooth' });
    expect(box.scrollTop).toBe(1000);
  });
});
