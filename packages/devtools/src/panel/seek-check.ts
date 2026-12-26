/**
 * The seek check: is the page the same after a jump to a position as after playing to it? Loads
 * the page once per path, has the agent take it, and compares what the paths found.
 */
import { signal } from '@preact/signals';
import { boundariesOf } from '../agent/describe.js';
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
} from '../agent/dom-state.js';
import {
  CHECK_KEY,
  type CheckPlan,
  type CheckResult,
  type OperationPlace,
  parseCheckResponse,
  type TimelineDescription,
} from '../protocol.js';
import { ask, type InspectedPage } from './connection.js';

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
  readonly restless: readonly string[];
  readonly differences: readonly ReportedDifference[];
}

export interface CheckProgress {
  readonly timeline: string;
  readonly path: PathKind;
  readonly done: number;
  readonly total: number;
}

type PathResult = CheckResult & { readonly build: string | null };

class Cancelled extends Error {}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** The first route at each route position. */
const routesOf = ({ routes }: TimelineDescription) =>
  new Map([...routes].reverse().map(({ name, position }) => [position, name] as const));

/** How often the check loads the page. */
export const loadsOf = (timeline: TimelineDescription) => 3 + routesOf(timeline).size;

export function createSeekCheck(page: InspectedPage) {
  const progress = signal<CheckProgress | null>(null);
  const report = signal<SeekReport | null>(null);
  const failure = signal<string | null>(null);
  let cancelled = false;

  /** Undefined while the page loads */
  const status = async () => {
    const answer = await ask(page, { type: 'check' }).catch(() => undefined);
    return answer?.agent ? parseCheckResponse(answer.text) : undefined;
  };

  /** One page load on one path. */
  const take = async (
    plan: CheckPlan,
    onDone: (positions: number) => void
  ): Promise<PathResult> => {
    const text = JSON.stringify(JSON.stringify(plan));
    const previous = await status();
    const kept = await page.evaluate(
      `(() => { try { sessionStorage.setItem(${JSON.stringify(CHECK_KEY)}, ${text}); return true; } catch { return false; } })()`
    );
    if (kept !== true) {
      throw new Error('The page may not use sessionStorage, which the check needs.');
    }
    await page.reloadWithAgent();
    let last = performance.now();
    let done = -1;
    for (;;) {
      if (cancelled) throw new Cancelled();
      await wait(POLL_MS);
      const response = await status();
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
  };

  const run = async (engine: number, timeline: TimelineDescription): Promise<void> => {
    if (progress.value) return;
    cancelled = false;
    const positions = boundariesOf(timeline);
    const end = positions[positions.length - 1];
    const routes = routesOf(timeline);
    const total = positions.length * 3 + routes.size;
    let before = 0;
    const load = async (
      path: PathKind,
      wanted: readonly number[],
      route: string | null = null
    ): Promise<PathResult> => {
      const at = (done: number) => {
        progress.value = { timeline: timeline.uri, path, done: before + done, total };
      };
      at(0);
      const id = `${Date.now()}-${Math.random()}`;
      const plan = { id, engine, timeline: timeline.uri, path, route, positions: wanted, end };
      const result = await take(plan, at);
      before += wanted.length;
      return result;
    };
    progress.value = { timeline: timeline.uri, path: 'linear', done: 0, total };
    const hash = await page.evaluate('location.hash').catch(() => undefined);
    // The paths change the route in the URL: a reload must come back to the one the user was at
    const restoreUrl = async () => {
      if (typeof hash !== 'string') return;
      const url = `location.pathname + location.search + ${JSON.stringify(hash)}`;
      await page.evaluate(`history.replaceState(history.state, '', ${url})`).catch(() => {});
    };
    failure.value = null;
    report.value = null;
    try {
      const linear = await load('linear', positions);
      const fresh = await load('fresh', positions);
      const endBack = await load('end-back', positions);
      const routed: PathResult[] = [];
      for (const [position, name] of routes) routed.push(await load('route', [position], name));
      const results = { linear, fresh, 'end-back': endBack, route: routed };
      if ([fresh, endBack, ...routed].some(({ build }) => build !== linear.build)) {
        throw new Error('The program was built again during the check.');
      }
      await restoreUrl();
      report.value = compare(timeline, routes, results);
    } catch (error) {
      await restoreUrl();
      if (error instanceof Cancelled) await page.reloadWithAgent().catch(() => {});
      else failure.value = error instanceof Error ? error.message : String(error);
    } finally {
      progress.value = null;
    }
  };

  return {
    /** Null when no check runs */
    progress,
    /** What the last check found */
    report,
    failure,
    run,
    cancel: () => {
      cancelled = true;
    },
  };
}

export type SeekCheck = ReturnType<typeof createSeekCheck>;

interface Results {
  readonly linear: PathResult;
  readonly fresh: PathResult;
  readonly 'end-back': PathResult;
  /** One per route */
  readonly route: readonly PathResult[];
}

export function compare(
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
  const ids = linear.ids.filter(id => !restless.has(id));
  const found = withoutEchoes(findDifferences(states, ids, isUnseen), linear);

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
    elements: ids.length,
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
