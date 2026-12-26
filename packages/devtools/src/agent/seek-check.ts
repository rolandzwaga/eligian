/**
 * One path of the seek check: brings the engine to every position in one way (see `PathKind`) and
 * keeps the state of the layout there, with the operation that last changed each part of it.
 *
 * Every path has a page load of its own, because a jump leaves in the page what it does not undo.
 */
import type { IDevtoolsEngine } from 'eligius';
import type { CheckedState, CheckPlan, CheckResult, OperationPlace } from '../protocol.js';
import { comparedState } from './dom-state.js';
import type { ElementHistory } from './element-history.js';
import type { Recorder } from './recorder.js';

const INTERVAL_MS = 25;
/** The longest wait for elements that keep changing */
const MAX_CHANGING_MS = 3000;
/** The longest wait for operations that go on while nothing changes */
const MAX_WORKING_MS = 1000;
const MAX_COMMAND_MS = 10_000;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export interface PathContext {
  readonly page: Window;
  readonly elements: ElementHistory;
  readonly recorder: Recorder;
  /** Called after every position */
  readonly onProgress: () => void;
  /** Whether nobody waits for the result any more */
  readonly isAbandoned: () => boolean;
}

export async function runPath(
  { engine, configuration }: IDevtoolsEngine,
  { timeline, path, route, positions, end }: CheckPlan,
  { page, elements, recorder, onProgress, isAbandoned }: PathContext
): Promise<CheckResult> {
  const layout = new DOMParser().parseFromString(configuration.layoutTemplate ?? '', 'text/html');
  const inLayout = [...layout.querySelectorAll('[id]:not([id=""])')];
  const ids = [...new Set(inLayout.map(({ id }) => id))];
  /** What never comes to rest: ids, and operations that do not end */
  const restless = new Set<string>();

  const command = async (what: string, run: () => Promise<unknown>) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${what} did not end within ${MAX_COMMAND_MS / 1000} s`)),
        MAX_COMMAND_MS
      );
    });
    try {
      await Promise.race([run(), late]);
    } finally {
      clearTimeout(timer);
    }
  };

  /** The state of every id as text, once nothing changes and no operation runs any more. */
  const settled = async (): Promise<string[]> => {
    const read = () => ids.map(id => JSON.stringify(comparedState(page, id)));
    const from = performance.now();
    let previous = read();
    for (;;) {
      finishAnimations(page.document);
      await delay(INTERVAL_MS);
      const next = read();
      const changing = ids.filter((id, i) => !restless.has(id) && next[i] !== previous[i]);
      const working = recorder.running().filter(operation => !restless.has(operation));
      const waited = performance.now() - from;
      const rests = changing.length === 0 && (working.length === 0 || waited >= MAX_WORKING_MS);
      if (rests || waited >= MAX_CHANGING_MS) {
        for (const name of [...changing, ...working]) restless.add(name);
        return next;
      }
      previous = next;
    }
  };

  const states = new Table<CheckedState>();
  const operations = new Table<OperationPlace>();
  const visits: { position: number; states: number[] }[] = [];

  const visit = async (position: number) => {
    const texts = await settled();
    const rows = texts.map((text, i) => {
      const element = page.document.getElementById(ids[i]);
      const by: Record<string, number> = {};
      for (const [key, place] of element ? elements.lastWriters(element) : []) {
        by[key] = operations.indexOf(place);
      }
      return states.indexOf({ ...JSON.parse(text), by });
    });
    visits.push({ position, states: rows });
    onProgress();
  };

  if (path === 'route') {
    await command(`Opening the route "${route}"`, () => {
      const navigated = engine.navigate(route ?? '', { history: 'none' });
      engine.pause();
      return navigated;
    });
    await visit(positions[0]);
  } else {
    // Paused at once: only the seeks move the position
    await command(`Going to the timeline "${timeline}"`, () => {
      const switched = engine.switchTimeline(timeline, 0);
      engine.pause();
      return switched;
    });
    const seek = (position: number) =>
      command(`The seek to ${position} s`, () => engine.seek(position));
    // The jumps go to the latest position first: what one leaves behind is then on elements that
    // the earlier positions do not have yet
    const ascending = [...positions].sort((a, b) => a - b);
    for (const position of path === 'linear' ? ascending : ascending.reverse()) {
      if (isAbandoned()) throw new Error('The check was abandoned');
      // The engine ignores a seek past the end, which a media file can have earlier
      if (position > (engine.duration ?? Number.POSITIVE_INFINITY)) continue;
      if (path === 'fresh') await seek(0);
      if (path === 'end-back') await seek(Math.min(end, engine.duration ?? end));
      await seek(position);
      await visit(position);
    }
  }
  return {
    ids,
    parents: ids.map(id => {
      const around = layout.getElementById(id)?.parentElement?.closest('[id]:not([id=""])');
      return around?.id ?? null;
    }),
    states: states.rows,
    operations: operations.rows,
    visits,
    restless: ids.filter(id => restless.has(id)),
  };
}

/** The same row is kept once: an answer has a state per element and position. */
class Table<T> {
  readonly rows: T[] = [];
  private readonly indexes = new Map<string, number>();

  indexOf(row: T): number {
    const text = JSON.stringify(row);
    let index = this.indexes.get(text);
    if (index === undefined) {
      index = this.rows.push(row) - 1;
      this.indexes.set(text, index);
    }
    return index;
  }
}

/** CSS transitions and animations play on the wall clock: the state is compared where they end. */
function finishAnimations(document: Document): void {
  // jsdom has no animations
  for (const animation of document.getAnimations?.() ?? []) {
    try {
      animation.finish();
    } catch {
      // It has no end
    }
  }
}
