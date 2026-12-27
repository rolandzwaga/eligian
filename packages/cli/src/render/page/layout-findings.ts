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

export function layoutFindings(page: Window & typeof globalThis): LayoutFinding[] {
  const { document, innerWidth, innerHeight } = page;
  const styleOf = (element: Element) => page.getComputedStyle(element);
  /** What is outside can be scrolled into view: by the page, or by a parent */
  const canBeReached = (element: Element, axis: 'X' | 'Y'): boolean => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (parent === document.body || parent === document.documentElement) continue;
      const overflow = styleOf(parent)[`overflow${axis}`];
      if (overflow === 'auto' || overflow === 'scroll') return true;
      if (overflow === 'hidden' || overflow === 'clip') return false;
    }
    const root = document.documentElement;
    return axis === 'Y' ? root.scrollHeight > innerHeight : root.scrollWidth > innerWidth;
  };
  const findings: LayoutFinding[] = [];
  for (const element of document.querySelectorAll<HTMLElement>('[id]')) {
    if (findings.length === MAX_FINDINGS) break;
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
    if ((beside && !canBeReached(element, 'X')) || (above && !canBeReached(element, 'Y'))) {
      add(
        'outside-the-page',
        `visible, but at x ${Math.round(box.left)} to ${Math.round(box.right)}, y ${Math.round(box.top)} to ${Math.round(box.bottom)} of a page of ${innerWidth} x ${innerHeight}`
      );
      continue;
    }
    const hasText = [...element.childNodes].some(
      node => node.nodeType === 3 && node.textContent?.trim()
    );
    const { overflowX, overflowY } = styleOf(element);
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
