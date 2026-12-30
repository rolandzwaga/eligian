/**
 * What looks wrong in the page as it is now, in words: for `eligian look`, beside the picture.
 * Only what can be measured without a guess about the design.
 */

export interface LayoutFinding {
  /** `#id` of the element */
  readonly selector: string;
  readonly problem: 'outside-the-page' | 'text-cut-off' | 'image-not-loaded';
  readonly detail: string;
}

const MAX_FINDINGS = 20;

/** Where Eligius puts what `announceToScreenReader` says: outside the page on purpose */
const LIVE_REGION = 'aria-live-region';

/** The two boxes have a part in common, seen along one axis */
function overlaps(element: Element, other: Element, axis: 'X' | 'Y'): boolean {
  const [one, two] = [element.getBoundingClientRect(), other.getBoundingClientRect()];
  return axis === 'X'
    ? one.right > two.left && one.left < two.right
    : one.bottom > two.top && one.top < two.bottom;
}

/** Between the start of the page and its end, as far as the page itself scrolls */
function isOnThePage(page: Window & typeof globalThis, element: Element, axis: 'X' | 'Y'): boolean {
  const { document, innerWidth, innerHeight, scrollX, scrollY } = page;
  const root = document.documentElement;
  const style = (one: Element) => page.getComputedStyle(one);
  // The overflow of <body> counts for the page when <html> has none
  const own = style(root)[`overflow${axis}`];
  const overflow =
    own === 'visible' && document.body ? style(document.body)[`overflow${axis}`] : own;
  if (overflow === 'hidden' || overflow === 'clip') return false;
  const box = element.getBoundingClientRect();
  if (axis === 'Y') {
    return box.bottom + scrollY > 0 && box.top + scrollY < Math.max(root.scrollHeight, innerHeight);
  }
  const width = Math.max(root.scrollWidth, innerWidth);
  // From right to left the page grows to the left
  const start = style(root).direction === 'rtl' ? innerWidth - width : 0;
  return box.right + scrollX > start && box.left + scrollX < start + width;
}

/** What is outside can be scrolled into view: by the page, or by a parent */
export function canBeReached(
  page: Window & typeof globalThis,
  element: Element,
  axis: 'X' | 'Y'
): boolean {
  const { document } = page;
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent === document.body || parent === document.documentElement) continue;
    const overflow = page.getComputedStyle(parent)[`overflow${axis}`];
    if (overflow === 'auto' || overflow === 'scroll') return true;
    // Cut off by this parent; inside its box it moves along with whatever scrolls further up
    const cuts = overflow === 'hidden' || overflow === 'clip';
    if (cuts && !overlaps(element, parent, axis)) return false;
  }
  return isOnThePage(page, element, axis);
}

export function layoutFindings(page: Window & typeof globalThis): LayoutFinding[] {
  const { document, innerWidth, innerHeight } = page;
  const findings: LayoutFinding[] = [];
  for (const element of document.querySelectorAll<HTMLElement>('[id]')) {
    if (findings.length === MAX_FINDINGS) break;
    if (element.id === LIVE_REGION) continue;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const add = (problem: LayoutFinding['problem'], detail: string) =>
      findings.push({ selector: `#${element.id}`, problem, detail });
    // Before the size: an image that did not load can have none
    if (element instanceof page.HTMLImageElement && element.complete && !element.naturalWidth) {
      add('image-not-loaded', `src "${element.getAttribute('src') ?? ''}"`);
    }
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;

    const beside = box.right <= 0 || box.left >= innerWidth;
    const above = box.bottom <= 0 || box.top >= innerHeight;
    if (
      (beside && !canBeReached(page, element, 'X')) ||
      (above && !canBeReached(page, element, 'Y'))
    ) {
      add(
        'outside-the-page',
        `visible, but at x ${Math.round(box.left)} to ${Math.round(box.right)}, y ${Math.round(box.top)} to ${Math.round(box.bottom)} of a page of ${innerWidth} x ${innerHeight}`
      );
      continue;
    }
    const hasText = [...element.childNodes].some(
      node => node.nodeType === 3 && node.textContent?.trim()
    );
    const { overflowX, overflowY } = page.getComputedStyle(element);
    const cuts = (overflow: string) => overflow === 'hidden' || overflow === 'clip';
    // A pixel of difference is rounding
    const wide = cuts(overflowX) && element.scrollWidth > element.clientWidth + 1;
    const high = cuts(overflowY) && element.scrollHeight > element.clientHeight + 1;
    if (hasText && (wide || high)) {
      add(
        'text-cut-off',
        `its content is ${element.scrollWidth} x ${element.scrollHeight} in a box of ${element.clientWidth} x ${element.clientHeight} that hides the rest`
      );
    }
  }
  return findings;
}
