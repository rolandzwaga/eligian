/**
 * What of the layout is compared when a position is reached in different ways, and how: the rules
 * of `eligian smoke --determinism` and of the seek check in the panel.
 */

/**
 * How a position is reached:
 * - `linear`: every start and end before it in order, as playing does
 * - `fresh`: a jump from 0
 * - `end-back`: a jump back from the end
 * - `route`: straight after the start, as a shared link does
 */
export type PathKind = 'linear' | 'fresh' | 'end-back' | 'route';

/** The compared state of one element. */
export interface ComparedState {
  readonly classes: readonly string[];
  /** The text content, trimmed and cut at {@link TEXT_LIMIT} */
  readonly text: string;
  /** The style attribute, '' when absent */
  readonly style: string;
  readonly visible: boolean;
}

/** By element id */
export type LayoutState = Readonly<Record<string, ComparedState>>;

export const TEXT_LIMIT = 200;

/** The state of the element with this id; one that is not in the page is empty and not visible. */
export function comparedState(window: Window, id: string): ComparedState {
  const element = window.document.getElementById(id);
  if (!element) return { classes: [], text: '', style: '', visible: false };
  return {
    classes: [...element.classList],
    text: (element.textContent ?? '').trim().slice(0, TEXT_LIMIT),
    style: element.getAttribute('style') ?? '',
    visible: isVisible(window, element),
  };
}

/**
 * No `hidden` attribute, and neither the element nor an ancestor computes `display: none`,
 * `visibility: hidden` or `opacity: 0` (opacity does not inherit).
 */
function isVisible(window: Window, element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute('hidden')) return false;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (style.opacity !== '' && Number(style.opacity) === 0) return false;
  }
  return true;
}

/**
 * Whether two texts are the same apart from whitespace: Flip's `absolute` takes elements out and
 * puts them back on the other side of the line breaks between them, which nobody sees. Of a text
 * cut at TEXT_LIMIT only the part both have is compared.
 */
export function sameText(a: string, b: string): boolean {
  const [first, second] = [a, b].map(text => text.replace(/\s+/g, ''));
  if (Math.max(a.length, b.length) < TEXT_LIMIT) return first === second;
  return first.startsWith(second) || second.startsWith(first);
}

/** The paths that are compared with `linear` */
export const OTHER_PATHS = ['fresh', 'end-back', 'route'] as const;

/** A value per path; `route` only at a route position. */
export type PathValues<T> = {
  readonly linear: T;
  readonly fresh: T;
  readonly 'end-back': T;
  readonly route?: T;
};

/** Whether `kind` has a value that is not linear play's. */
export function differsFromLinear(
  values: PathValues<string | boolean>,
  kind: (typeof OTHER_PATHS)[number]
): boolean {
  const { [kind]: value, linear } = values;
  if (typeof value === 'string' && typeof linear === 'string') return !sameText(value, linear);
  return value !== undefined && value !== linear;
}

/** One thing of one element that is not the same on every path. */
export interface Difference {
  readonly id: string;
  /** `class <name>`, `text`, `style` or `visible` */
  readonly key: string;
  readonly className?: string;
  /** For a class: whether the element has it */
  readonly values: PathValues<string | boolean>;
}

/** A difference with the positions that have it, the latest first; the values are of that one. */
export interface FoundDifference extends Difference {
  readonly positions: readonly number[];
}

function differencesOf(id: string, states: PathValues<ComparedState>): Difference[] {
  const { linear, fresh, 'end-back': endBack, route } = states;
  const paths = [linear, fresh, endBack, ...(route ? [route] : [])];
  const classes = [...new Set(paths.flatMap(state => state.classes))].sort();
  const all: Difference[] = [
    ...classes.map(className => ({
      id,
      key: `class ${className}`,
      className,
      values: {
        linear: linear.classes.includes(className),
        fresh: fresh.classes.includes(className),
        'end-back': endBack.classes.includes(className),
        route: route?.classes.includes(className),
      },
    })),
    ...(['text', 'style', 'visible'] as const).map(key => ({
      id,
      key,
      values: {
        linear: linear[key],
        fresh: fresh[key],
        'end-back': endBack[key],
        route: route?.[key],
      },
    })),
  ];
  return all.filter(({ values }) => OTHER_PATHS.some(kind => differsFromLinear(values, kind)));
}

/**
 * One difference per element and class or property. The jump paths visit the latest position first,
 * so the latest one that differs comes nearest to the cause.
 */
export function findDifferences(
  states: PathValues<ReadonlyMap<number, LayoutState>>,
  ids: readonly string[],
  /** Which differences at one position do not count; every one counts without it */
  isIgnored: (difference: Difference, states: PathValues<ComparedState>) => boolean = () => false
): FoundDifference[] {
  const found = new Map<string, FoundDifference & { readonly positions: number[] }>();
  for (const position of [...states.linear.keys()].sort((a, b) => b - a)) {
    const [linear, fresh, endBack, route] = (['linear', 'fresh', 'end-back', 'route'] as const).map(
      kind => states[kind]?.get(position)
    );
    if (!linear || !fresh || !endBack) continue;
    for (const id of ids) {
      const element = {
        linear: linear[id],
        fresh: fresh[id],
        'end-back': endBack[id],
        route: route?.[id],
      };
      for (const difference of differencesOf(id, element)) {
        if (isIgnored(difference, element)) continue;
        const key = `${id}\u0000${difference.key}`;
        const seen = found.get(key);
        if (seen) seen.positions.push(position);
        else found.set(key, { ...difference, positions: [position] });
      }
    }
  }
  return [...found.values()];
}
