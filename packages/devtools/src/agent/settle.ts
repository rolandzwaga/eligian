/**
 * When a page has come to rest after a jump: the rule of `eligian smoke --determinism` and of the
 * seek check in the panel.
 */
import type { ComparedState } from './dom-state.js';

const INTERVAL_MS = 25;
/** The longest wait for elements that keep changing */
const MAX_CHANGING_MS = 3000;
/** The longest wait for operations that go on while nothing changes */
const MAX_WORKING_MS = 1000;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const PARTS = ['classes', 'text', 'style', 'visible'] as const;

/** `card text`: an element id with what of the element is compared */
const nameOf = (id: string, part: (typeof PARTS)[number]) =>
  `${id} ${part === 'classes' ? 'class' : part}`;

export interface SettlingPage {
  readonly ids: readonly string[];
  readonly read: (id: string) => ComparedState;
  /** The operations that have not ended */
  readonly working: () => readonly string[];
  /** Brings what plays on the wall clock to its end */
  readonly finishAnimations: () => unknown;
  /**
   * What never came to rest at an earlier position, which is not waited for again: `card text`,
   * and operations that do not end. Gets what does not come to rest now.
   */
  readonly restless: Set<string>;
}

/** The state of every id, once nothing changes and no operation runs any more. */
export async function settledStates({
  ids,
  read,
  working,
  finishAnimations,
  restless,
}: SettlingPage): Promise<readonly ComparedState[]> {
  const from = performance.now();
  let previous = ids.map(read);
  for (;;) {
    await finishAnimations();
    await delay(INTERVAL_MS);
    const next = ids.map(read);
    const changing = ids.flatMap((id, index) =>
      PARTS.filter(part => String(next[index][part]) !== String(previous[index][part])).map(part =>
        nameOf(id, part)
      )
    );
    const moving = changing.filter(name => !restless.has(name));
    const busy = working().filter(name => !restless.has(name));
    const waited = performance.now() - from;
    const rests = moving.length === 0 && (busy.length === 0 || waited >= MAX_WORKING_MS);
    if (rests || waited >= MAX_CHANGING_MS) {
      for (const name of [...moving, ...busy]) restless.add(name);
      return next;
    }
    previous = next;
  }
}

/** Whether a difference is about something that never came to rest, which cannot be compared. */
export const isRestless = (
  restless: ReadonlySet<string>,
  { id, key }: { readonly id: string; readonly key: string }
) => restless.has(`${id} ${key.startsWith('class ') ? 'class' : key}`);

/** What of these elements never came to rest, as `card text`. */
export const restlessParts = (restless: ReadonlySet<string>, ids: readonly string[]): string[] =>
  ids.flatMap(id => PARTS.map(part => nameOf(id, part)).filter(name => restless.has(name)));
