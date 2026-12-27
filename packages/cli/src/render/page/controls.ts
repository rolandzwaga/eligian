/**
 * What only makes sense for a viewer who can click, during `eligian render` (spec 063): a progress
 * bar or a slider, and the player controls around it. They are hidden, as a video has a player of its
 * own.
 *
 * It starts at a bar and goes up for as long as the parent holds nothing but controls. The page can
 * lay itself out for the video by the attribute `data-eligian-render` on `<html>`, and keep an
 * element with `data-eligian-keep`.
 */

/** On `<html>`, for the stylesheet of the presentation */
export const RENDER_MARK = 'data-eligian-render';
const KEEP = '[data-eligian-keep]';
const HIDDEN = 'data-eligian-hidden';

const BAR = 'input[type=range], progress, [role=progressbar], [role=slider]';
const CONTROL = 'button, input, output';

export interface ControlsOptions {
  /** The elements that a `ProgressbarController` fills */
  readonly fills: readonly string[];
  /** The containers of the timelines: the presentation itself, which is never hidden */
  readonly stages: readonly string[];
}

export function hideControls(document: Document, { fills, stages }: ControlsOptions): void {
  const bars = [BAR, ...fills].join(', ');
  const controls = [bars, CONTROL].join(', ');
  const shown = [KEEP, ...stages].join(', ');
  const holds = (element: Element, selector: string) =>
    element.matches(selector) || element.querySelector(selector) !== null;
  const hasText = (element: Element) =>
    [...element.childNodes].some(node => node.nodeType === 3 && node.nodeValue?.trim());

  for (const bar of document.querySelectorAll(bars)) {
    if (bar.closest(`[${HIDDEN}], ${KEEP}`) || holds(bar, shown)) continue;
    let element = bar;
    for (;;) {
      const parent = element.parentElement;
      if (!parent || parent === document.body || holds(parent, shown) || hasText(parent)) break;
      if (![...parent.children].every(child => holds(child, controls))) break;
      element = parent;
    }
    element.setAttribute(HIDDEN, '');
  }
  // The controls that the browser draws
  for (const media of document.querySelectorAll('video[controls], audio[controls]')) {
    if (!media.closest(KEEP)) media.removeAttribute('controls');
  }
}

export interface HideOptions {
  /** Undefined with `--keep-controls` */
  readonly controls?: ControlsOptions;
  /** `--hide`: a selector */
  readonly hidden?: string;
}

/** Hides `hidden`, and with `controls` the player controls, also those that are added later. */
export function installControls(
  { document, MutationObserver }: Window & typeof globalThis,
  { controls, hidden }: HideOptions
): void {
  const style = document.createElement('style');
  const selectors = [`[${HIDDEN}]`, ...(hidden === undefined ? [] : [`:is(${hidden})`])];
  style.textContent = `${selectors.join(', ')} { display: none !important; }`;
  document.head.append(style);
  if (!controls) return;
  const known = {
    // A selector that an action gets as a parameter is not one yet
    fills: controls.fills.filter(selector => isSelector(document, selector)),
    stages: controls.stages.filter(selector => isSelector(document, selector)),
  };
  document.documentElement.setAttribute(RENDER_MARK, '');
  // Before the browser lays out what was added
  new MutationObserver(() => hideControls(document, known)).observe(document, {
    childList: true,
    subtree: true,
  });
  hideControls(document, known);
}

export function isSelector(document: Document, text: string): boolean {
  try {
    document.querySelector(text);
    return true;
  } catch {
    return false;
  }
}
