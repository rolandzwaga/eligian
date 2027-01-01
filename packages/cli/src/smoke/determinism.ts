/**
 * `smoke --determinism` (spec 058 phase 3, FR-030–FR-032; plan B2, P8): the DOM of a program
 * whose timeline is a function of the position is the same at every boundary t, however the
 * engine got there. Per played timeline three fresh engines each run `init`, then
 * `switchTimeline(uri, 0)`, then one path over the boundaries:
 * - linear: ascending seeks (Interpretation I-2)
 * - fresh: for each t, a seek to 0, then to t
 * - end-back: for each t, a seek to the end, then back to t
 * and the state of every layout id (classes, text, style, visible) is compared at each t, by the
 * rules that the seek check of Eligius DevTools has too (`@eligian/devtools/agent`, dom-state.ts).
 *
 * A timeline with routes (spec 061 phase 3, FR-033) also compares its route positions, and has a
 * fourth path there:
 * - route: `init`, then `navigate(name)` straight to the route, as a shared link does; no visit
 *   to 0 or to another route comes first
 * Each route position gets an engine of its own: what a jump to one route left in the DOM can hide
 * what a jump to another one misses.
 *
 * The fresh and end-back paths visit the boundaries in DESCENDING order (2026-11-05, T015): a
 * seek never resets the DOM, so what an earlier visit left behind is still there at a later one.
 * Visiting the latest t first, each t is reached before any visit that could leave something on
 * the elements the ranges before t touch, and a difference is reported at the first boundary the
 * jump paths visit (the latest), where FR-031's location rule finds the range that ends before it.
 *
 * Import constraint (plan B1, P19): no module-scope side effects, `window` is a parameter, and no
 * value import of jsdom, eligius or jquery.
 */
import {
  comparedState,
  differsFromLinear,
  type FoundDifference,
  findDifferences,
  isRestless,
  type LayoutState,
  OTHER_PATHS,
  type PathKind,
  restlessParts,
  settledStates,
} from '@eligian/devtools/agent';
import type { EligianMap, SourceLocation } from '@eligian/language';
import { LIFECYCLE_ACTION_NAME } from '@eligian/language/mcp';
import type {
  IDevtoolsEngine,
  IDevtoolsHook,
  IEligiusEngine,
  IEngineConfiguration,
  IOperationExecution,
  IOperationRun,
  ITimelineConfiguration,
} from 'eligius';
import { boundaries } from './boundaries.js';
import { finishFreeAnimations, injectStyles } from './dom-environment.js';
import { inFile } from './engine-error-format.js';
import { initPhase } from './init-failure.js';
import type { SmokeProblem } from './smoke-runner.js';
import { touchedSelectors } from './touched-selectors.js';

/** The paths that walk one engine over many positions */
type HookWindow = Window & { __ELIGIUS_DEVTOOLS_HOOK__?: IDevtoolsHook };

type SeekPathKind = Exclude<PathKind, 'route'>;

export interface DeterminismEnvironment {
  readonly window: Window & typeof globalThis;
  /** A fresh, not started engine over the runnable config (smokeConfig's createEngine) */
  readonly createEngine: () => IEligiusEngine;
  readonly step: (what: string, run: () => unknown) => Promise<void>;
  /** Every id of config.layoutTemplate (scanLayoutElements(...).ids, as runScenario reads them) */
  readonly layoutIds: readonly string[];
  /** The program's CSS texts (readCssFiles) */
  readonly css: readonly string[];
  /** Back to a page without content, for the next engine */
  readonly resetPage: () => void;
  /** The name of a timeline in the source */
  readonly nameOf: (timeline: ITimelineConfiguration) => string;
}

/**
 * The state once nothing changes any more (see `settle.ts` of the agent). A Flip morph after a jump
 * plays on the wall clock: the state is compared where it ends.
 */
async function quiescentState(
  { window, layoutIds }: DeterminismEnvironment,
  working: () => readonly string[],
  restless: Set<string>
): Promise<LayoutState> {
  const states = await settledStates({
    ids: layoutIds,
    read: id => comparedState(window, id),
    working,
    finishAnimations: finishFreeAnimations,
    restless,
  });
  return Object.fromEntries(layoutIds.map((id, index) => [id, states[index]]));
}

/** Follows which operations run on the engines that are made from now on. */
function followOperations(window: HookWindow) {
  const running = new Map<IOperationRun, string>();
  const ended = ({ run }: IOperationExecution) => void running.delete(run);
  window.__ELIGIUS_DEVTOOLS_HOOK__ = {
    registerEngine({ services }: IDevtoolsEngine) {
      services.operationObserver = {
        // The operations of one run never overlap
        beforeOperation: ({ run, index }) =>
          void running.set(run, `${run.action.id} ${run.phase} ${index}`),
        afterOperation: ended,
        operationFailed: ended,
      };
    },
  };
  return {
    working: () => [...running.values()],
    stop: () => void delete window.__ELIGIUS_DEVTOOLS_HOOK__,
  };
}

/**
 * One fresh engine over a reset page with the program's CSS: `init`, `run`, `stop`, `destroy`.
 */
async function onFreshEngine(
  env: DeterminismEnvironment,
  kind: PathKind,
  run: (engine: IEligiusEngine, working: () => readonly string[]) => Promise<void>
): Promise<void> {
  const { step } = env;
  env.resetPage();
  const removeStyles = injectStyles(env.window, env.css);
  const operations = followOperations(env.window);
  const engine = env.createEngine();
  try {
    await step(
      `determinism (${kind}) init`,
      initPhase('start', () => engine.init())
    );
    await run(engine, operations.working);
    await step(`determinism (${kind}) stop`, () => engine.stop());
    await step(
      `determinism (${kind}) destroy`,
      initPhase('end', () => engine.destroy())
    );
  } catch (error) {
    // A started engine keeps playing until it is destroyed
    engine.destroy().catch(() => {});
    throw error;
  } finally {
    operations.stop();
    removeStyles();
  }
}

/** The state at each of `positions`, reached on one fresh engine by `kind`: init, switchTimeline(uri, 0), the path. */
export async function pathStates(
  env: DeterminismEnvironment,
  timeline: ITimelineConfiguration,
  kind: SeekPathKind,
  positions: readonly number[],
  /** What never came to rest, on this path or one before it */
  restless: Set<string> = new Set()
): Promise<ReadonlyMap<number, LayoutState>> {
  const { step } = env;
  const name = env.nameOf(timeline);
  const walk = boundaries(timeline);
  const end = walk[walk.length - 1] ?? 0;
  const wanted = [...new Set(positions)].sort((a, b) => a - b);
  // Linear play passes every boundary up to the last wanted position; the jump paths visit the
  // wanted positions latest first (see the header)
  const visits =
    kind === 'linear'
      ? [...new Set([...walk.filter(t => t <= (wanted[wanted.length - 1] ?? 0)), ...wanted])].sort(
          (a, b) => a - b
        )
      : [...wanted].reverse();

  const states = new Map<number, LayoutState>();
  await onFreshEngine(env, kind, async (engine, working) => {
    // Paused at once (switchTimeline plays unless pause() follows the call): only the
    // seeks move the playhead, so a clock-driven element (a ProgressbarController's
    // width) shows the seeked position, not wherever the clock was at the snapshot
    await step(`determinism (${kind}) switch to '${name}'`, () => {
      const switched = engine.switchTimeline(timeline.uri, 0);
      engine.pause();
      return switched;
    });
    for (const t of visits) {
      if (kind === 'fresh')
        await step(`determinism (fresh) seek 0s in '${name}'`, () => engine.seek(0));
      if (kind === 'end-back')
        await step(`determinism (end-back) seek ${end}s in '${name}'`, () => engine.seek(end));
      await step(`determinism (${kind}) seek ${t}s in '${name}'`, () => engine.seek(t));
      if (wanted.includes(t)) states.set(t, await quiescentState(env, working, restless));
    }
  });
  return states;
}

/**
 * The state at each route position (`routes`: position → route name), each reached by a jump on a
 * fresh engine of its own (see the header). `history: 'none'`: a smoke run leaves the URL alone.
 */
async function routeStates(
  env: DeterminismEnvironment,
  timeline: ITimelineConfiguration,
  routes: ReadonlyMap<number, string>,
  restless: Set<string>
): Promise<ReadonlyMap<number, LayoutState>> {
  const states = new Map<number, LayoutState>();
  for (const [position, name] of routes) {
    await onFreshEngine(env, 'route', async (engine, working) => {
      // Paused at once, as the switch of the other paths
      await env.step(
        `determinism (route) navigate to '${name}' in '${env.nameOf(timeline)}'`,
        () => {
          const navigated = engine.navigate(name, { history: 'none' });
          engine.pause();
          return navigated;
        }
      );
      states.set(position, await quiescentState(env, working, restless));
    });
  }
  return states;
}

/** The first route name at each route position of `timeline`. */
function routesByPosition(
  timeline: ITimelineConfiguration,
  config: IEngineConfiguration
): ReadonlyMap<number, string> {
  const routes = new Map<number, string>();
  for (const { name, timelineUri, position } of config.routes ?? []) {
    if (timelineUri !== timeline.uri || position === undefined || routes.has(position)) continue;
    routes.set(position, name);
  }
  return routes;
}

/** FR-031's message: every differing path named, `<n>` the further boundaries (FR-032). */
function message({ id, key, className, values, positions }: FoundDifference): string {
  const [at, ...further] = positions;
  const recurs = further.length;
  const show = (value: string | boolean) =>
    className !== undefined ? (value ? 'present' : 'absent') : JSON.stringify(value);
  // Paths that agree with each other are named together
  const groups = new Map<string, string[]>();
  for (const kind of OTHER_PATHS) {
    const value = values[kind];
    if (value === undefined || !differsFromLinear(values, kind)) continue;
    const shown = show(value);
    groups.set(shown, [...(groups.get(shown) ?? []), kind]);
  }
  const others = [...groups].map(
    ([shown, kinds]) => `${shown} after the ${kinds.join(' and ')} path`
  );
  const subject = className !== undefined ? `class '${className}'` : `${key} `;
  const linear = `${className !== undefined ? ' ' : ''}${show(values.linear)}`;
  const more = `recurs at ${recurs} more ${recurs === 1 ? 'boundary' : 'boundaries'}`;
  return `element #${id}: ${subject}${linear} after linear play to ${at}s, ${others.join(', ')} (${more})`;
}

/**
 * FR-031 location: among the timeline's ranged actions whose operations touch `#<id>`, the one
 * whose start or end is the latest ≤ t. An open range (`at 5s..`, no end) counts by its start;
 * when none qualifies, the open range touching it with the earliest start after t (a seek back
 * before its start ends it, so a difference there comes from it). The `on enter` / `on leave`
 * action (open from 0) is not a range.
 */
function rangeLocation(
  timeline: ITimelineConfiguration,
  config: IEngineConfiguration,
  map: EligianMap,
  id: string,
  at: number
): SmokeProblem['location'] {
  const actions = new Map((config.actions ?? []).map(action => [action.name, action]));
  let best: { time: number; actionId: string } | undefined;
  let openAfter: { time: number; actionId: string } | undefined;
  for (const action of timeline.timelineActions) {
    const { start, end } = action.duration;
    if (end === undefined && action.name === LIFECYCLE_ACTION_NAME) continue;
    const touched = new Set([
      ...touchedSelectors(action.startOperations, actions),
      ...touchedSelectors(action.endOperations ?? [], actions),
    ]);
    if (!touched.has(`#${id}`)) continue;
    if (end === undefined && start > at && (openAfter === undefined || start < openAfter.time)) {
      openAfter = { time: start, actionId: action.id };
    }
    const times = (end === undefined ? [start] : [start, end]).filter(time => time <= at);
    if (times.length === 0) continue;
    const time = Math.max(...times);
    if (best === undefined || time > best.time) best = { time, actionId: action.id };
  }
  const found = best ?? openAfter;
  return found ? inFile(map.actions[found.actionId]?.location, map) : undefined;
}

/**
 * FR-030–FR-032: one problem per (timeline, element, class | property), at the first boundary the
 * jump paths visit (the latest), with the recurrence count over the others. A timeline's problems
 * are reported once its paths are compared, before the next timeline's engines are built
 * (FR-033: `ndjson` streams each one as soon as it is found).
 */
export async function checkDeterminism(
  env: DeterminismEnvironment,
  config: IEngineConfiguration,
  map: EligianMap,
  options: {
    readonly names: readonly string[];
    readonly timelines: readonly ITimelineConfiguration[];
    /** Each timeline's declaration, by config index: FR-031's fallback location */
    readonly timelineLocations?: readonly (SourceLocation | undefined)[];
    readonly report: (problem: SmokeProblem) => void;
    /** What a run before this one found (timeline, element, class or property); this one adds its own and leaves those out */
    readonly found: Set<string>;
    /** Said after each message, when the engines of `env` differ from the usual ones */
    readonly circumstance?: string;
  }
): Promise<void> {
  for (const timeline of options.timelines) {
    const index = config.timelines.indexOf(timeline);
    const name = options.names[index] ?? timeline.uri;
    const routes = routesByPosition(timeline, config);
    const positions = [...new Set([...boundaries(timeline), ...routes.keys()])].sort(
      (a, b) => a - b
    );
    const restless = new Set<string>();
    const states = {
      linear: await pathStates(env, timeline, 'linear', positions, restless),
      fresh: await pathStates(env, timeline, 'fresh', positions, restless),
      'end-back': await pathStates(env, timeline, 'end-back', positions, restless),
      route: await routeStates(env, timeline, routes, restless),
    };
    const declaration = inFile(options.timelineLocations?.[index], map);
    const notCompared = restlessParts(restless, env.layoutIds).filter(part => {
      const key = JSON.stringify([index, 'restless', part]);
      return !options.found.has(key) && options.found.add(key);
    });
    if (notCompared.length > 0) {
      options.report({
        code: 'position-not-compared',
        severity: 'warning',
        message: `not compared, because it never came to rest: ${notCompared.map(part => `#${part}`).join(', ')}${options.circumstance ?? ''}`,
        timeline: name,
        ...(declaration ? { location: declaration } : {}),
      });
    }
    const differences = findDifferences(states, env.layoutIds, difference =>
      isRestless(restless, difference)
    );
    for (const difference of differences) {
      const { id, values, positions: differing } = difference;
      const at = differing[0];
      const key = JSON.stringify([index, id, difference.className ?? difference.key]);
      if (options.found.has(key)) continue;
      options.found.add(key);
      // FR-031: the range, otherwise the timeline's declaration
      const location = rangeLocation(timeline, config, map, id, at) ?? declaration;
      options.report({
        code: 'position-nondeterministic',
        severity: 'error',
        message: `${message(difference)}${options.circumstance ?? ''}`,
        timeline: name,
        time: at,
        ...(location ? { location } : {}),
        expected: JSON.stringify(values.linear),
        // JSON leaves out an undefined `route` (not a route position)
        actual: JSON.stringify({
          fresh: values.fresh,
          'end-back': values['end-back'],
          route: values.route,
        }),
      });
    }
  }
}
