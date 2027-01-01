/**
 * The seek check: is the page the same after a jump to a position as after playing to it? Loads
 * the page once per path, has the agent take it (`seek-check.ts`), and compares what the paths
 * found. It runs outside the page: in the panel, and in the CLI for `eligian_inspect`.
 */
import type {
  CheckPlan,
  CheckResponse,
  CheckResult,
  OperationPlace,
  TimelineDescription,
} from '../protocol.js';
import { changedAttribute } from './change-text.js';
import { boundariesOf } from './describe.js';
import {
  type ComparedState,
  type Difference,
  differsFromLinear,
  type FoundDifference,
  findDifferences,
  type LayoutState,
  OTHER_PATHS,
  type PathKind,
  type PathValues,
} from './dom-state.js';
import { preview } from './preview.js';
import { isRestless } from './settle.js';

const POLL_MS = 100;
/** The longest time without a new position; one position can take two seeks and a wait */
const MAX_SILENCE_MS = 25_000;

export interface ReportedValue {
  readonly path: PathKind;
  readonly value: string | boolean;
  /** The operation that made it so; null when none did, or it is not known */
  readonly by: OperationPlace | null;
}

export interface ReportedDifference extends FoundDifference {
  /** Linear play first, then the paths that differ from it */
  readonly shown: readonly ReportedValue[];
  /** The first route at the position */
  readonly route: string | null;
}

export interface SeekReport {
  readonly timeline: string;
  /** The places of the operations are those of this build */
  readonly build: string | null;
  readonly positions: number;
  readonly elements: number;
  /** What never came to rest and is not compared: `card text` */
  readonly restless: readonly string[];
  readonly differences: readonly ReportedDifference[];
}

export interface CheckProgress {
  readonly timeline: string;
  readonly path: PathKind;
  readonly done: number;
  readonly total: number;
}

export const PATH_LABELS: Readonly<Record<PathKind, string>> = {
  linear: 'After playing',
  fresh: 'After a jump from the start',
  'end-back': 'After a jump back from the end',
  route: 'After opening the route',
};

/** The value as a short text; a style as what is different from playing. */
export function shownValue(
  { key, className, values }: ReportedDifference,
  { path, value }: ReportedValue
): string {
  if (className !== undefined) return value ? 'there' : 'not there';
  if (key === 'visible') return value ? 'visible' : 'not visible';
  if (key === 'style' && path !== 'linear') {
    return changedAttribute('style', String(values.linear), String(value));
  }
  return value === '' ? 'empty' : preview(value);
}

type PathResult = CheckResult & { readonly build: string | null };

/** The page that is checked, as the panel or the CLI reaches it. */
export interface CheckedPage {
  /** What the agent says about its check; undefined while the page loads */
  status(): Promise<CheckResponse | undefined>;
  /** Loads the page again, with this plan for its agent */
  load(plan: CheckPlan): Promise<void>;
  /** Rejects to stop the check */
  wait(ms: number): Promise<void>;
  onProgress?(progress: CheckProgress): void;
}

/** The first route at each route position. */
const routesOf = ({ routes }: TimelineDescription) =>
  new Map([...routes].reverse().map(({ name, position }) => [position, name] as const));

/** How often the check loads the page. */
export const loadsOf = (timeline: TimelineDescription) => 3 + routesOf(timeline).size;

/** How many positions it goes to, over all paths. */
export const visitsOf = (timeline: TimelineDescription) =>
  boundariesOf(timeline).length * 3 + routesOf(timeline).size;

/** One page load on one path. */
async function take(
  page: CheckedPage,
  plan: CheckPlan,
  onDone: (positions: number) => void
): Promise<PathResult> {
  const previous = await page.status();
  await page.load(plan);
  let last = performance.now();
  let done = -1;
  for (;;) {
    await page.wait(POLL_MS);
    const response = await page.status();
    if (response?.id === plan.id) {
      if (response.failure !== null) throw new Error(response.failure);
      if (response.result) return { ...response.result, build: response.build };
      if (response.done !== done) {
        done = response.done;
        last = performance.now();
        onDone(done);
      }
    } else if (response && response.session !== previous?.session) {
      throw new Error('The page was loaded again during the check.');
    }
    if (performance.now() - last > MAX_SILENCE_MS) {
      throw new Error(
        done < 0
          ? 'The presentation did not start. The console can have the reason.'
          : 'The page does not answer any more.'
      );
    }
  }
}

/** Every path of one timeline. It leaves the page stopped, on the last path. */
export async function checkTimeline(
  page: CheckedPage,
  engine: number,
  timeline: TimelineDescription
): Promise<SeekReport> {
  const positions = boundariesOf(timeline);
  const end = positions[positions.length - 1];
  const routes = routesOf(timeline);
  const total = visitsOf(timeline);
  let before = 0;
  const load = async (
    path: PathKind,
    wanted: readonly number[],
    route: string | null = null
  ): Promise<PathResult> => {
    const at = (done: number) =>
      page.onProgress?.({ timeline: timeline.uri, path, done: before + done, total });
    at(0);
    const id = `${Date.now()}-${Math.random()}`;
    const plan = { id, engine, timeline: timeline.uri, path, route, positions: wanted, end };
    const result = await take(page, plan, at);
    before += wanted.length;
    return result;
  };
  const linear = await load('linear', positions);
  const fresh = await load('fresh', positions);
  const endBack = await load('end-back', positions);
  const routed: PathResult[] = [];
  for (const [position, name] of routes) routed.push(await load('route', [position], name));
  if ([fresh, endBack, ...routed].some(({ build }) => build !== linear.build)) {
    throw new Error('The program was built again during the check.');
  }
  return compare(timeline, routes, { linear, fresh, 'end-back': endBack, route: routed });
}

interface Results {
  readonly linear: PathResult;
  readonly fresh: PathResult;
  readonly 'end-back': PathResult;
  /** One per route */
  readonly route: readonly PathResult[];
}

function compare(
  timeline: TimelineDescription,
  routes: ReadonlyMap<number, string>,
  results: Results
): SeekReport {
  const { linear } = results;
  const byPath = {
    linear: [linear],
    fresh: [results.fresh],
    'end-back': [results['end-back']],
    route: results.route,
  };
  const all = Object.values(byPath).flat();
  const restless = new Set(all.flatMap(result => result.restless));
  const states = {
    linear: statesOf(byPath.linear),
    fresh: statesOf(byPath.fresh),
    'end-back': statesOf(byPath['end-back']),
    route: statesOf(byPath.route),
  };
  const found = withoutEchoes(
    findDifferences(
      states,
      linear.ids,
      (difference, states) => isRestless(restless, difference) || isUnseen(difference, states)
    ),
    linear
  );

  const writer = (path: PathKind, position: number, id: string, key: string) => {
    for (const { visits, ids, states, operations } of byPath[path]) {
      const visit = visits.find(visit => visit.position === position);
      const index = visit && states[visit.states[ids.indexOf(id)]]?.by[key];
      if (index !== undefined) return operations[index] ?? null;
    }
    return null;
  };
  /** Whether it is seen follows from a class or a style: these have the operation */
  const explained = new Set(
    found.filter(({ key }) => key === 'style' || key.startsWith('class ')).map(({ id }) => id)
  );
  const differences = found.map(difference => {
    const { id, key, values, positions } = difference;
    const [position] = positions;
    const shown = (['linear', ...OTHER_PATHS] as const).flatMap(path => {
      const value = values[path];
      if (value === undefined || (path !== 'linear' && !differsFromLinear(values, path))) return [];
      const by = key === 'visible' && explained.has(id) ? null : writer(path, position, id, key);
      return [{ path, value, by }];
    });
    return { ...difference, shown, route: routes.get(position) ?? null };
  });
  return {
    timeline: timeline.uri,
    build: linear.build,
    positions: linear.visits.length,
    elements: linear.ids.length,
    restless: [...restless],
    differences: differences.sort((a, b) => a.positions[0] - b.positions[0]),
  };
}

function statesOf(results: readonly CheckResult[]): ReadonlyMap<number, LayoutState> {
  return new Map(
    results.flatMap(({ ids, states, visits }) =>
      visits.map(({ position, states: rows }) => {
        const layout: Record<string, ComparedState> = {};
        ids.forEach((id, index) => {
          const state = states[rows[index]];
          if (state) layout[id] = state;
        });
        return [position, layout] as const;
      })
    )
  );
}

/** The style of an element that is hidden on every path, such as the place of a pinned label. */
const isUnseen = ({ key }: Difference, states: PathValues<ComparedState>) =>
  key === 'style' && !Object.values(states).some(state => state?.visible);

/**
 * Without what follows from another difference: an element is hidden because one around it is, and
 * it has another text because one in it has.
 */
function withoutEchoes(
  found: readonly FoundDifference[],
  { ids, parents }: CheckResult
): readonly FoundDifference[] {
  const parentOf = new Map(ids.map((id, index) => [id, parents[index]] as const));
  const around = (id: string) => {
    const outer: string[] = [];
    for (let next = parentOf.get(id); next && !outer.includes(next); next = parentOf.get(next)) {
      outer.push(next);
    }
    return outer;
  };
  const of = (key: string) => new Set(found.filter(item => item.key === key).map(({ id }) => id));
  const hidden = of('visible');
  const echoedText = new Set([...of('text')].flatMap(around));
  return found.filter(({ id, key }) => {
    if (key === 'visible') return !around(id).some(outer => hidden.has(outer));
    return key !== 'text' || !echoedText.has(id);
  });
}
