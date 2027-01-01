/**
 * Smooth scrolls in the time of the page. The browser moves them in real time, so a video would show
 * them at another speed on every computer.
 */
import type { RenderClock } from './clock.js';

type Page = Window & typeof globalThis;
type Place = { readonly left: number; readonly top: number };

interface SmoothScroll {
  readonly from: Place;
  readonly to: Place;
  readonly startedAt: number;
  readonly duration: number;
}

/** Chrome's speed: 3000 px take 0.8 s, 12000 px 1.5 s */
const durationOf = (from: Place, to: Place) =>
  14 * Math.sqrt(Math.max(Math.abs(to.left - from.left), Math.abs(to.top - from.top)));

/** CSS `ease`, cubic-bezier(0.25, 0.1, 0.25, 1), which is close to what Chrome does */
export function ease(time: number): number {
  const bezier = (one: number, two: number, at: number) =>
    3 * one * at * (1 - at) ** 2 + 3 * two * at ** 2 * (1 - at) + at ** 3;
  let [low, high] = [0, 1];
  for (let round = 0; round < 20; round++) {
    const middle = (low + high) / 2;
    if (bezier(0.25, 0.25, middle) < time) low = middle;
    else high = middle;
  }
  return bezier(0.1, 1, high);
}

/** Replaces the methods and properties by which a script scrolls. With `atOnce` no scroll takes time. */
export function installScroll(page: Page, clock: RenderClock, atOnce: boolean): void {
  const running = new Map<Element, SmoothScroll>();
  const { scrollTo } = page.Element.prototype as { scrollTo: (options: ScrollToOptions) => void };
  const place = (element: Element, { left, top }: Place) =>
    scrollTo.call(element, { left, top, behavior: 'instant' });
  const placeOf = ({ scrollLeft, scrollTop }: Element): Place => ({
    left: scrollLeft,
    top: scrollTop,
  });

  const scroll = (
    boxes: readonly Element[],
    behavior: ScrollBehavior | undefined,
    toTarget: () => void
  ) => {
    const before = boxes.map(box => [box, placeOf(box)] as const);
    toTarget();
    for (const [box, from] of before) {
      const to = placeOf(box);
      running.delete(box);
      const smooth =
        behavior === 'smooth' ||
        (behavior !== 'instant' && page.getComputedStyle(box).scrollBehavior === 'smooth');
      if (atOnce || !smooth || (from.left === to.left && from.top === to.top)) continue;
      place(box, from);
      running.set(box, { from, to, startedAt: clock.now(), duration: durationOf(from, to) });
    }
  };

  const ofThePage = () => page.document.scrollingElement ?? page.document.documentElement;
  const withParents = (element: Element | null): Element[] =>
    element ? [element, ...withParents(element.parentElement)] : [];

  const replace = (target: object, name: string, boxesOf: (self: unknown) => Element[]) => {
    const methods = target as Record<string, (...args: unknown[]) => void>;
    const real = methods[name];
    if (!real) return;
    methods[name] = function (this: unknown, ...args) {
      const [first] = args;
      const options = typeof first === 'object' && first !== null ? first : undefined;
      // `scrollTo(x, y)` and `scrollIntoView(true)` have no place for a behavior
      const instant = options
        ? [{ ...options, behavior: 'instant' }]
        : name === 'scrollIntoView'
          ? [{ block: first === false ? 'end' : 'start', behavior: 'instant' }]
          : args.length > 1
            ? [{ left: Number(first) || 0, top: Number(args[1]) || 0, behavior: 'instant' }]
            : args;
      scroll(boxesOf(this), (options as ScrollOptions | undefined)?.behavior, () =>
        real.apply(this, instant)
      );
    };
  };
  for (const name of ['scroll', 'scrollTo', 'scrollBy']) {
    replace(page.Element.prototype, name, self => [self as Element]);
    replace(page, name, () => [ofThePage()]);
  }
  replace(page.Element.prototype, 'scrollIntoView', self => withParents(self as Element));

  // An assignment is a scroll too, which `scroll-behavior: smooth` makes a slow one
  for (const [name, side] of [
    ['scrollTop', 'top'],
    ['scrollLeft', 'left'],
  ] as const) {
    const own = Object.getOwnPropertyDescriptor(page.Element.prototype, name);
    if (!own) continue;
    Object.defineProperty(page.Element.prototype, name, {
      ...own,
      set(this: Element, value: number) {
        scroll([this], undefined, () =>
          scrollTo.call(this, { [side]: Number(value) || 0, behavior: 'instant' })
        );
      },
    });
  }

  clock.beforeFrames(async () => {
    for (const [box, { from, to, startedAt, duration }] of running) {
      const passed = (clock.now() - startedAt) / duration;
      const part = passed >= 1 ? 1 : ease(passed);
      place(box, {
        left: from.left + (to.left - from.left) * part,
        top: from.top + (to.top - from.top) * part,
      });
      if (passed >= 1) running.delete(box);
    }
  });
}
