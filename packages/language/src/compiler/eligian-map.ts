/**
 * Eligian map (audit feature idea #14): from the compiled Eligius JSON back to
 * the .eligian source, for runtime errors and the live playhead.
 *
 * The IR's SourceMap is keyed by the ids the emitted configuration keeps, so
 * the map is built from the optimized IR: every action (init, named, event and
 * timeline) with its source location and, per phase, each operation's system
 * name, location and the action it calls (requestAction). The CLI writes it as
 * `<out>.eligian-map.json` (`--eligian-map`); the preview uses it directly.
 *
 * Eligius reports a failing timeline action as (actionId, phase, operation
 * system name, operation index), where the operation is the innermost one:
 * when it failed inside an action the timeline action called, the index is
 * that action's. Since Eligius 4.2 it also reports the operation path (every
 * startAction / endAction on the way, outermost first), which
 * {@link locateEngineError} follows to the one operation; without a path it
 * searches the called actions for the name and index.
 */
import type { IEngineConfiguration, IOperationConfiguration, TOperationData } from 'eligius';
import { ROUTE_ACTION_PREFIX } from './constants.js';
import type { SourceLocation } from './types/common.js';
import type { EligiusIR } from './types/eligius-ir.js';
import type { OperationOrigin } from './types/operation-origin.js';

export interface EligianMapOperation {
  readonly systemName: string;
  readonly location?: SourceLocation;
  /** For requestAction: the name of the requested action */
  readonly calls?: string;
  /**
   * Spec 058 Phase 3 (FR-042): the construct that generated the operation. Optional because
   * maps are also read back from JSON files.
   */
  readonly origin?: OperationOrigin;
}

export type EligianMapActionKind = 'init' | 'action' | 'event' | 'timeline';

export interface EligianMapAction {
  readonly name: string;
  readonly kind: EligianMapActionKind;
  readonly location?: SourceLocation;
  readonly start: readonly EligianMapOperation[];
  readonly end: readonly EligianMapOperation[];
  /** Timeline actions: the timeline's uri (as compiled) */
  readonly timelineUri?: string;
  /** Timeline actions: the time range in seconds; no end for an open-ended action */
  readonly duration?: { readonly start: number; readonly end?: number };
}

/** Spec 061: a route of the compiled configuration (`config.routes[i]`) */
export interface EligianMapRoute {
  readonly name: string;
  readonly timelineUri: string;
  /** Optional in the type (action routes have none, A-3); set for every route Eligian emits */
  readonly position?: number;
  readonly location?: SourceLocation;
}

/** A mark of a timeline (`mark intro at 5s`); the compiled configuration does not have it. */
export interface EligianMapMark {
  readonly name: string;
  readonly timelineUri: string;
  readonly position: number;
  readonly location?: SourceLocation;
}

/** A note for the speaker (`note "Ask who has used it" at 39s`), likewise. */
export interface EligianMapNote extends Omit<EligianMapMark, 'name'> {
  readonly text: string;
}

export interface EligianMap {
  readonly version: 1;
  /** The compiled .eligian file; locations without a `file` are in it (set by the CLI) */
  readonly source?: string;
  /** By action id (the ids in the compiled configuration) */
  readonly actions: Readonly<Record<string, EligianMapAction>>;
  /** The names of the timelines in the source, in the order of `config.timelines` */
  readonly timelineNames?: readonly string[];
  /** Spec 061: one entry per config.routes[i], same order */
  readonly routes?: readonly EligianMapRoute[];
  readonly marks?: readonly EligianMapMark[];
  readonly notes?: readonly EligianMapNote[];
}

/** Build the map for a compiled (optimized) IR. */
export function buildEligianMap(ir: EligiusIR): EligianMap {
  const { config, sourceMap } = ir;
  const actions: Record<string, EligianMapAction> = {};
  const operations = (ops: readonly IOperationConfiguration<TOperationData>[] | undefined) =>
    (ops ?? []).map(
      (op): EligianMapOperation => ({
        systemName: op.systemName,
        location: sourceMap.operations.get(op.id),
        origin: sourceMap.origins.get(op.id),
        ...(op.systemName === 'requestAction' &&
        typeof (op.operationData as { systemName?: unknown } | undefined)?.systemName === 'string'
          ? { calls: (op.operationData as { systemName: string }).systemName }
          : {}),
      })
    );
  const add = (
    kind: EligianMapActionKind,
    list: IEngineConfiguration['actions'] | undefined,
    location: (id: string) => SourceLocation | undefined
  ) => {
    for (const action of list ?? []) {
      actions[action.id] = {
        name: action.name,
        kind,
        location: location(action.id),
        start: operations(action.startOperations),
        end: operations(action.endOperations),
      };
    }
  };

  add('init', config.initActions, id => sourceMap.actions.get(id));
  add('action', config.actions, id => sourceMap.actions.get(id));
  for (const action of config.eventActions ?? []) {
    actions[action.id] = {
      name: action.name,
      kind: 'event',
      location: sourceMap.actions.get(action.id),
      start: operations(action.startOperations),
      end: [],
    };
  }
  for (const timeline of config.timelines ?? []) {
    for (const action of timeline.timelineActions ?? []) {
      actions[action.id] = {
        name: action.name,
        kind: 'timeline',
        location: sourceMap.timelineActions.get(action.id),
        start: operations(action.startOperations),
        end: operations(action.endOperations),
        timelineUri: timeline.uri,
        duration:
          action.duration.end === undefined || action.duration.end < 0
            ? { start: action.duration.start }
            : { start: action.duration.start, end: action.duration.end },
      };
    }
  }
  const routes = (config.routes ?? []).map(
    (route, i): EligianMapRoute => ({
      name: route.name,
      timelineUri: route.timelineUri,
      ...(route.position !== undefined ? { position: route.position } : {}),
      location: sourceMap.routes[i],
    })
  );
  const marks = sourceMap.marks.map(
    ({ sourceLocation, ...mark }): EligianMapMark => ({ ...mark, location: sourceLocation })
  );
  const notes = sourceMap.notes.map(
    ({ sourceLocation, ...note }): EligianMapNote => ({ ...note, location: sourceLocation })
  );
  return {
    version: 1,
    actions,
    timelineNames: sourceMap.timelineNames,
    ...(routes.length > 0 ? { routes } : {}),
    ...(marks.length > 0 ? { marks } : {}),
    ...(notes.length > 0 ? { notes } : {}),
  };
}

/** What Eligius' `error` event says about a failing action (IEngineActionError). */
export interface EngineErrorInfo {
  readonly actionId: string;
  readonly phase: 'start' | 'end';
  readonly operationSystemName?: string;
  readonly operationIndex?: number;
  /**
   * Eligius 4.2+: the operations from the action to the failing one, outermost
   * first (each index is in the list of the action the previous entry started)
   */
  readonly operationPath?: readonly { readonly systemName: string; readonly index: number }[];
}

/** An operation an engine error can come from, with the actions called on the way. */
export interface EngineErrorCandidate {
  readonly operation: EligianMapOperation;
  /** Names of the actions the timeline action called on the way to the operation */
  readonly via: readonly string[];
}

export interface LocatedEngineError {
  /** The failing timeline action */
  readonly action: EligianMapAction;
  /** The failing operation, when it could be identified */
  readonly operation?: EligianMapOperation;
  /** Names of the actions the timeline action called on the way to the operation */
  readonly via: readonly string[];
  /** Whether the operation was found through the error's operation path (exact) */
  readonly exact: boolean;
  /** Where to report: the operation, else the action */
  readonly location?: SourceLocation;
  /**
   * Other operations that match the report as well. Eligius names only the
   * innermost operation (system name and index in its own list), so when the
   * timeline action and an action it calls both have that operation at that
   * index, the error can come from either. Empty when the operation path
   * identified it.
   */
  readonly alternatives: readonly EngineErrorCandidate[];
}

const MAX_CALL_DEPTH = 8;

/**
 * Find the source of an engine error. With an operation path (Eligius 4.2+)
 * it is followed through the called actions to the one failing operation.
 * Without one (or when it does not fit the map), the operations with the
 * reported system name at the reported index are searched, in the action's
 * phase and in the actions it calls (through requestAction + startAction /
 * endAction, recursively): the action's own operation first, then the called
 * actions' in call order; the first is reported, the others are
 * `alternatives`. Falls back to the action itself.
 */
export function locateEngineError(
  map: EligianMap,
  error: EngineErrorInfo
): LocatedEngineError | undefined {
  const action = map.actions[error.actionId];
  if (!action) return undefined;
  const byName = callableActions(map);

  const phaseOps = error.phase === 'end' ? action.end : action.start;
  const exact = followOperationPath(phaseOps, error.operationPath, byName);
  if (exact) {
    return {
      action,
      operation: exact.operation,
      via: exact.via,
      exact: true,
      location: exact.operation.location ?? action.location,
      alternatives: [],
    };
  }

  const { operationIndex: index, operationSystemName: systemName } = error;
  const candidates: EngineErrorCandidate[] = [];
  const seen = new Set<EligianMapOperation>();
  const search = (ops: readonly EligianMapOperation[], via: readonly string[], depth: number) => {
    if (index === undefined) return;
    const direct = ops[index];
    if (
      direct &&
      (systemName === undefined || direct.systemName === systemName) &&
      !seen.has(direct)
    ) {
      seen.add(direct);
      candidates.push({ operation: direct, via });
    }
    if (depth >= MAX_CALL_DEPTH) return;
    for (let i = 0; i < ops.length; i++) {
      const called = ops[i].calls ? byName.get(ops[i].calls!) : undefined;
      if (!called) continue;
      // requestAction is followed by startAction (its start ops) or endAction (its end ops)
      const phase = ops[i + 1]?.systemName === 'endAction' ? called.end : called.start;
      search(phase, [...via, called.name], depth + 1);
    }
  };

  search(phaseOps, [], 0);
  const [found, ...alternatives] = candidates;
  return {
    action,
    operation: found?.operation,
    via: found?.via ?? [],
    exact: false,
    location: found?.operation.location ?? action.location,
    alternatives,
  };
}

/** An init action's failure: a rejected engine.init() (start) or destroy() (end); no actionId. */
export type InitFailureInfo = Omit<EngineErrorInfo, 'actionId'>;

/**
 * Spec 060 FR-019: the source of a failure of an init action, following its operation path
 * through the start (init) or end (destroy) lists of the map's `kind: 'init'` actions.
 * Without a path, the reported name and index are the one-entry path.
 * One fitting action: exact; several: the first (config order), the others as alternatives;
 * none: undefined.
 */
export function locateInitFailure(
  map: EligianMap,
  failure: InitFailureInfo
): LocatedEngineError | undefined {
  return locatedFit(
    fittingOperations(map, {
      ...failure,
      actionKind: 'init',
      phase: failure.phase === 'end' ? 'end' : 'start',
    })
  );
}

/** A failing operation known by its path (or its name and index) only, and what narrows it. */
export interface OperationPathQuery {
  readonly operationPath?: EngineErrorInfo['operationPath'];
  readonly operationSystemName?: string;
  readonly operationIndex?: number;
  /** Only this phase; without it, the start and then the end operations of each action */
  readonly phase?: 'start' | 'end';
  readonly actionName?: string;
  readonly actionKind?: EligianMapActionKind;
  /** Leave out the generated `__route__*` actions */
  readonly skipRouteActions?: boolean;
}

/**
 * Spec 061 phase 3 (FR-013): the source of a failing operation that was reported without an
 * action id, over all actions the query allows. Paths that lead to the same operation count
 * once. One operation left: exact; several: the first (map order), the others as
 * alternatives; none: undefined.
 */
export function locateOperationPath(
  map: EligianMap,
  query: OperationPathQuery
): LocatedEngineError | undefined {
  const seen = new Set<EligianMapOperation>();
  return locatedFit(
    fittingOperations(map, query).filter(({ candidate: { operation } }) => {
      if (seen.has(operation)) return false;
      seen.add(operation);
      return true;
    })
  );
}

/** An action whose operations an operation path fits, with the operation it leads to. */
interface OperationPathFit {
  readonly action: EligianMapAction;
  readonly candidate: EngineErrorCandidate;
}

/** Every action the query allows that its path fits, in map order, once per fitting phase. */
function fittingOperations(map: EligianMap, query: OperationPathQuery): OperationPathFit[] {
  const { operationPath, operationSystemName: systemName, operationIndex: index } = query;
  const path =
    Array.isArray(operationPath) && operationPath.length > 0
      ? operationPath
      : systemName !== undefined && index !== undefined
        ? [{ systemName, index }]
        : undefined;
  if (!path) return [];
  const byName = callableActions(map);
  const phases = query.phase ? [query.phase] : (['start', 'end'] as const);
  const fits: OperationPathFit[] = [];
  for (const action of Object.values(map.actions)) {
    if (query.actionKind !== undefined && action.kind !== query.actionKind) continue;
    if (query.actionName !== undefined && action.name !== query.actionName) continue;
    if (query.skipRouteActions && action.name.startsWith(ROUTE_ACTION_PREFIX)) continue;
    for (const phase of phases) {
      const candidate = followOperationPath(action[phase], path, byName);
      if (candidate) fits.push({ action, candidate });
    }
  }
  return fits;
}

/** The first fit as the located error (exact when it is the only one), the others as alternatives. */
function locatedFit(fits: readonly OperationPathFit[]): LocatedEngineError | undefined {
  const [first, ...rest] = fits;
  if (!first) return undefined;
  return {
    action: first.action,
    operation: first.candidate.operation,
    via: first.candidate.via,
    exact: rest.length === 0,
    location: first.candidate.operation.location ?? first.action.location,
    alternatives: rest.map(fit => fit.candidate),
  };
}

/** The named actions an operation path can start, by name (the first of each name). */
function callableActions(map: EligianMap): Map<string, EligianMapAction> {
  const byName = new Map<string, EligianMapAction>();
  for (const candidate of Object.values(map.actions)) {
    if (candidate.kind === 'action' && !byName.has(candidate.name)) {
      byName.set(candidate.name, candidate);
    }
  }
  return byName;
}

/**
 * The operation an operation path leads to, or undefined when the path does
 * not fit the map (a missing or renamed operation, a call that cannot be
 * followed). Each entry but the last is a startAction / endAction: the action
 * it starts is the one the nearest requestAction before it requested, and the
 * next entry is in that action's start (startAction) or end (endAction) list.
 */
function followOperationPath(
  phaseOps: readonly EligianMapOperation[],
  path: EngineErrorInfo['operationPath'],
  byName: ReadonlyMap<string, EligianMapAction>
): EngineErrorCandidate | undefined {
  if (!Array.isArray(path) || path.length === 0) return undefined;
  let ops = phaseOps;
  const via: string[] = [];
  for (const [step, entry] of path.entries()) {
    const operation = Number.isInteger(entry?.index) ? ops[entry.index] : undefined;
    if (!operation || operation.systemName !== entry.systemName) return undefined;
    if (step === path.length - 1) return { operation, via };
    let requested: string | undefined;
    for (let i = entry.index - 1; i >= 0 && requested === undefined; i--) {
      requested = ops[i]?.calls;
    }
    const called = requested === undefined ? undefined : byName.get(requested);
    if (!called) return undefined;
    ops = entry.systemName === 'endAction' ? called.end : called.start;
    via.push(called.name);
  }
  return undefined;
}

/**
 * The source of a JSON path into the compiled configuration, in the notation
 * of Eligius' resolver and `lintConfiguration`
 * (`timelines[0].timelineActions[2].startOperations[1].operationData.selector`):
 * the operation the path is in, else the action, else nothing (a path above
 * every action, or an operation the compiler generated without a location).
 * A path in `routes[i]` is the route's declaration (spec 061).
 */
export function locateConfigPath(
  map: EligianMap,
  config: IEngineConfiguration,
  jsonPath: string
): SourceLocation | undefined {
  const route = /^routes\[(\d+)\]/.exec(jsonPath);
  if (route) return map.routes?.[Number(route[1])]?.location;
  let value: unknown = config;
  let action: EligianMapAction | undefined;
  let phase: 'start' | 'end' | undefined;
  let operationIndex: number | undefined;
  let previousKey: string | undefined;
  for (const [, key, index, quoted] of jsonPath.matchAll(/([^.[\]]+)|\[(\d+)\]|\["([^"]*)"\]/g)) {
    if (value === null || typeof value !== 'object') break;
    const step = key ?? quoted;
    value =
      index !== undefined
        ? (value as unknown[])[Number(index)]
        : (value as Record<string, unknown>)[step!];
    if (
      index !== undefined &&
      (previousKey === 'startOperations' || previousKey === 'endOperations')
    ) {
      phase = previousKey === 'startOperations' ? 'start' : 'end';
      operationIndex = Number(index);
    }
    const id = (value as { id?: unknown } | undefined)?.id;
    if (typeof id === 'string' && map.actions[id]) {
      action = map.actions[id];
      phase = undefined;
      operationIndex = undefined;
    }
    previousKey = step;
  }
  if (!action) return undefined;
  const operation =
    phase !== undefined && operationIndex !== undefined
      ? (phase === 'start' ? action.start : action.end)[operationIndex]
      : undefined;
  return operation?.location ?? action.location;
}

/** The name of the timeline's `on enter` / `on leave` action. */
const LIFECYCLE_ACTION_NAME = 'timeline-lifecycle';

/**
 * The timeline actions of `timelineUri` running at `position` (seconds): the
 * ranges `[start, end)` holding it, and the open ranges (`at 5s..`, no end)
 * that have started. The `on enter` / `on leave` action, which runs all the
 * time, is left out.
 */
export function activeTimelineActions(
  map: EligianMap,
  timelineUri: string,
  position: number
): EligianMapAction[] {
  return Object.values(map.actions).filter(
    action =>
      action.kind === 'timeline' &&
      action.timelineUri === timelineUri &&
      action.name !== LIFECYCLE_ACTION_NAME &&
      action.duration !== undefined &&
      action.duration.start <= position &&
      (action.duration.end === undefined || position < action.duration.end)
  );
}
