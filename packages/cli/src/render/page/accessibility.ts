/**
 * What `eligian a11y` asks of the page as it is now (spec 065 phase 3): the findings of axe-core,
 * the controls that the Tab key should reach, and the content that can be seen.
 *
 * axe-core is not in this script: `a11y.ts` puts it in the page, as `window.axe`.
 */
import type { AxeResults, Result, RunOptions } from 'axe-core';
import { NESTED_MS, type RenderClock } from './clock.js';
import { canBeReached } from './layout-findings.js';

type Page = Window &
  typeof globalThis & {
    axe?: { run: (context: Document, options: RunOptions) => Promise<AxeResults> };
  };

/** One element that a rule of axe-core has something to say about */
export interface RuleHit {
  /** The id of the rule, such as `color-contrast` */
  readonly rule: string;
  readonly message: string;
  readonly selector: string;
  /** The criteria of WCAG, such as `1.4.3` */
  readonly wcag: readonly string[];
}

export interface AuditAnswer {
  readonly violations: readonly RuleHit[];
  /** What axe-core cannot decide: a person has to look */
  readonly review: readonly RuleHit[];
}

/** An element that the Tab key goes to, or should go to */
export interface TabStop {
  readonly selector: string;
  /** Somebody who looks at the page can see it */
  readonly shown: boolean;
  /** Tab has to reach it: not when one of a group stands for the others */
  readonly expected: boolean;
}

export interface Focused {
  readonly selector: string;
  readonly shown: boolean;
  /** The keys go to another page, which cannot be followed */
  readonly frame: boolean;
}

/** WCAG 2.2, levels A and AA */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const FOCUSABLE =
  'a[href], area[href], button, input:not([type=hidden]), select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable], [tabindex]';
const NATIVE = 'a[href], button, input, select, textarea, summary';
/** In these one tab stop stands for all, and the arrow keys do the rest */
const COMPOSITE =
  '[role=toolbar], [role=tablist], [role=radiogroup], [role=menu], [role=menubar], [role=listbox], [role=grid], [role=tree]';
const CONTENT = `img[alt]:not([alt=""]), svg[aria-label], canvas[aria-label], [role=img], video, ${NATIVE}`;

/** `1.4.3` of the tag `wcag143`, `1.4.11` of `wcag1411` */
const criterion = (tag: string): string[] => {
  const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
  return match ? [`${match[1]}.${match[2]}.${match[3]}`] : [];
};

/** An id that is made while the page loads is another one the next time */
const MADE_ID = /[0-9a-f]{8}-[0-9a-f]{4}-/i;

/** The shortest path from the nearest id: `#chapter > p:nth-child(2)` */
function selectorOf(element: Element): string {
  if (element.id && !MADE_ID.test(element.id)) return `#${CSS.escape(element.id)}`;
  const parent = element.parentElement;
  const name = element.localName;
  if (!parent || name === 'body') return name;
  return `${selectorOf(parent)} > ${name}:nth-child(${[...parent.children].indexOf(element) + 1})`;
}

function isShown(page: Page, element: Element): boolean {
  if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const box = element.getBoundingClientRect();
  // A pixel: the usual way to hide a text from the eye only
  if (box.width <= 1 || box.height <= 1) return false;
  const beside = box.right <= 0 || box.left >= page.innerWidth;
  const above = box.bottom <= 0 || box.top >= page.innerHeight;
  return !(
    (beside && !canBeReached(page, element, 'X')) ||
    (above && !canBeReached(page, element, 'Y'))
  );
}

/**
 * A field that is invisible by itself, on a place that is not, or with a label that is not: something
 * else is drawn for it, which is the usual way to style a checkbox or a slider.
 */
const isDrawnOtherwise = (page: Page, element: Element): boolean =>
  element.matches('input, select') &&
  ((page.getComputedStyle(element).opacity === '0' &&
    element.parentElement !== null &&
    isShown(page, element.parentElement)) ||
    [...((element as HTMLInputElement).labels ?? [])].some(label => isShown(page, label)));

const isVisibleStop = (page: Page, element: Element): boolean =>
  isShown(page, element) || isDrawnOtherwise(page, element);

/** Why a contrast is not measured when there is no text to read: an icon, or one sign */
const NO_TEXT = ['shortTextContent', 'nonBmp'];

const hits = (page: Page, results: readonly Result[]): RuleHit[] =>
  results.flatMap(({ id, help, tags, nodes }) =>
    nodes
      .map(({ any, all, none, target }) => ({ check: [...all, ...none, ...any][0], target }))
      .filter(({ check }) => !NO_TEXT.includes(check?.data?.messageKey))
      .map(({ check, target }) => {
        const selector = target.flat().join(' ');
        const element = page.document.querySelector(selector);
        return {
          rule: id,
          message: `${help}: ${check?.message ?? ''}`.replace(/: $/, ''),
          selector: element ? selectorOf(element) : selector,
          wcag: tags.flatMap(criterion),
        };
      })
  );

export function installAccessibility(page: Page, clock: RenderClock) {
  const { document } = page;
  const active = (): Element | undefined => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    return !element || element === document.body || element === document.documentElement
      ? undefined
      : element;
  };

  return {
    /** The rules of axe-core on the whole page */
    audit: async (): Promise<AuditAnswer> => {
      let results: AxeResults | undefined;
      let failure: unknown;
      page
        .axe!.run(document, {
          runOnly: { type: 'tag', values: TAGS },
          // A link past the menu: a presentation has no pages that repeat one
          rules: { bypass: { enabled: false } },
          resultTypes: ['violations', 'incomplete'],
          iframes: false,
          preload: false,
        })
        .then(
          answer => {
            results = answer;
          },
          error => {
            failure = error;
          }
        );
      // It waits with the timers of the page, which only run in a step
      while (!results && failure === undefined) {
        const now = clock.now();
        const next = clock.nextTimer() ?? now;
        // A big page needs more timers than the clock runs at one moment: then a few ms pass
        await clock.step(next <= now + NESTED_MS ? next : now);
        if (!results && failure === undefined) await clock.delay(1);
      }
      if (!results) throw failure;
      return { violations: hits(page, results.violations), review: hits(page, results.incomplete) };
    },

    tabStops: (): TabStop[] =>
      [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].flatMap(element => {
        const composite = element.closest(COMPOSITE) !== null;
        const inOrder = element.tabIndex >= 0;
        if (element.matches(':disabled') || element.closest('[inert]')) return [];
        // `tabindex="-1"` takes a control out of the order; on anything else it is for `setFocus`
        if (!inOrder && (composite || !element.matches(NATIVE))) return [];
        if (!element.checkVisibility({ visibilityProperty: true })) return [];
        const shown = isVisibleStop(page, element);
        const one = composite || element.matches('input[type=radio], iframe, audio, video');
        return [{ selector: selectorOf(element), shown, expected: shown && !one }];
      }),

    /** The next Tab goes to the first control of the page */
    leaveFocus: (): void => {
      const start = document.createElement('span');
      start.tabIndex = -1;
      document.body.prepend(start);
      start.focus({ preventScroll: true });
      start.remove();
    },

    focused: (): Focused | undefined => {
      const element = active();
      return (
        element && {
          selector: selectorOf(element),
          shown: isVisibleStop(page, element),
          frame: element.localName === 'iframe',
        }
      );
    },

    /** The texts, images and controls that can be seen */
    content: (): string[] =>
      [...document.body.querySelectorAll('*')]
        .filter(
          element =>
            (element.matches(CONTENT) ||
              [...element.childNodes].some(
                node => node.nodeType === 3 && node.textContent?.trim()
              )) &&
            !element.matches('script, style, noscript, template') &&
            !element.closest('[aria-hidden=true]') &&
            isShown(page, element)
        )
        .map(selectorOf),
  };
}

export type AccessibilityPage = ReturnType<typeof installAccessibility>;
