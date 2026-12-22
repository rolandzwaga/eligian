/**
 * How `eligian smoke` words and locates an engine error (spec 058 phase 4, FR-017 / FR-040; plan
 * B1), shared with `eligian dev` so a runtime report reads the same in both.
 *
 * Import constraint: `node:path`, `@eligian/language` and type-only imports; no jsdom, no eligius
 * and no dom-environment.ts, no module side effects.
 */
import * as nodePath from 'node:path';
import {
  type EligianMap,
  type EngineErrorCandidate,
  type LocatedEngineError,
  locateOperationPath,
  type SourceLocation,
} from '@eligian/language';
import type { IEngineConfiguration } from 'eligius';

/** Eligius' warning when a `selectElement` selector matches nothing; group 1 is the selector. */
export const SELECTOR_MISS = /^selector '(.+)' wasn't found!$/;

/*
 * Eligius' wording of route errors (spec 061 phase 3, FR-013); the lines are in the engine-factory
 * chunk of eligius 4.5.0 (4.6.0 has the same wording; `route-error-contract.spec.ts` checks it).
 */
/** A controller's action failed (:10436); groups: the action's name and the phase. */
const ACTION_FAILED = /action '([^']+)' \((start|end)\) failed/;
/** An event action failed (:12784). */
const EVENT_FAILED = /^Error in eventbus listener for "/;
/** `navigateToRoute` got a name that is not a route (:17412). */
const UNKNOWN_ROUTE = /\bunknown route\b/;
/** A known route could not be reached, from the engine (:17380) or the URL (:2479); its name. */
const UNREACHABLE_ROUTE =
  /\[EngineServices\] navigateToRoute\('([^']+)'\): engine\.navigate\(\) failed|\[RouteHistoryAdapter\] Navigating to route '([^']+)' from the URL failed/;

/** What a reported error carries beyond its message (spec 061 phase 3, FR-012). */
export interface ErrorDetails {
  /** The texts of the `cause` chain, outermost first, joined with `: `. */
  readonly cause?: string;
  readonly operationSystemName?: string;
  readonly operationIndex?: number;
  readonly operationPath?: readonly { readonly systemName: string; readonly index: number }[];
}

/**
 * What the Errors among `values` carry beyond `message`; `{}` when nothing. A cause text that
 * `message` or an outer cause already contains is left out. The operation fields come from the
 * first error that names an operation. `DEV_CLIENT_SCRIPT` has the same logic for the page: both
 * run the cases of `error-details-cases.ts`.
 */
export function errorDetails(values: readonly unknown[], message: string): ErrorDetails {
  const seen = new Set<unknown>();
  const texts: string[] = [];
  let operation: ErrorDetails | undefined;
  const take = (text: string) => {
    if (text && ![message, ...texts].some(taken => taken.includes(text))) texts.push(text);
  };
  for (const value of values) {
    let current = value;
    while (current instanceof Error && !seen.has(current)) {
      seen.add(current);
      const error: Error & ErrorDetails & { readonly cause?: unknown } = current;
      if (!operation && typeof error.operationSystemName === 'string') operation = error;
      current = error.cause;
      if (current instanceof Error) take(current.message);
      else if (typeof current === 'string') take(current);
    }
  }
  return {
    ...(texts.length > 0 && { cause: texts.join(': ') }),
    ...(operation && { operationSystemName: operation.operationSystemName }),
    ...(operation?.operationIndex !== undefined && { operationIndex: operation.operationIndex }),
    ...(operation?.operationPath !== undefined && { operationPath: operation.operationPath }),
  };
}

export interface RouteErrorInfo extends ErrorDetails {
  readonly message: string;
}

export interface RouteErrorLocation {
  readonly location: SourceLocation & { readonly file: string };
  readonly exact: boolean;
  readonly alternatives: readonly EngineErrorCandidate[];
}

/**
 * The source of a route error (spec 061 phase 3, FR-013): the failing `navigateToRoute`, or the
 * declaration of a route that could not be reached. Undefined for any other error, or when
 * nothing fits. The report has no action id, so Eligius' wording narrows the operations that fit
 * the path.
 */
export function routeErrorLocation(
  map: EligianMap,
  error: RouteErrorInfo
): RouteErrorLocation | undefined {
  if (isNavigateFailure(error)) {
    const [, actionName, phase] = ACTION_FAILED.exec(error.message) ?? [];
    const located = locateOperationPath(map, {
      operationPath: error.operationPath,
      operationSystemName: error.operationSystemName,
      operationIndex: error.operationIndex,
      ...(actionName !== undefined
        ? { actionName, phase: phase === 'end' ? 'end' : 'start', actionKind: 'action' }
        : EVENT_FAILED.test(error.message) && { actionKind: 'event' }),
      // The compiler checked the names in the generated `navigate to route` actions
      skipRouteActions: UNKNOWN_ROUTE.test(error.message) || UNKNOWN_ROUTE.test(error.cause ?? ''),
    });
    const location = inFile(located?.location, map);
    return located && location
      ? { location, exact: located.exact, alternatives: located.alternatives }
      : undefined;
  }
  const name = unreachableRoute(error);
  if (name === undefined) return undefined;
  const location = inFile(map.routes?.find(route => route.name === name)?.location, map);
  return location && { location, exact: true, alternatives: [] };
}

/**
 * The text of a route error (its message, its cause and the other places that fit) and its
 * source, when it has one; undefined when it is not a route error.
 */
export function describeRouteError(
  map: EligianMap,
  error: RouteErrorInfo
): { readonly message: string; readonly located?: RouteErrorLocation } | undefined {
  if (!isNavigateFailure(error) && unreachableRoute(error) === undefined) return undefined;
  const located = routeErrorLocation(map, error);
  const cause = error.cause ? `: ${error.cause}` : '';
  return {
    message: `${error.message}${cause}${alsoAt(located?.alternatives ?? [], map)}`,
    ...(located && { located }),
  };
}

function isNavigateFailure(error: RouteErrorInfo): boolean {
  return error.operationSystemName === 'navigateToRoute';
}

/** The route Eligius reports as known but not reached. */
function unreachableRoute(error: RouteErrorInfo): string | undefined {
  const match = UNREACHABLE_ROUTE.exec(error.message);
  return match?.[1] ?? match?.[2];
}

/** The message of a `smoke-engine-error`: the failing operation, then the other candidates. */
export function engineErrorText(
  error: { message: string; cause?: unknown; phase?: string; operationSystemName?: string },
  located: LocatedEngineError | undefined,
  map: EligianMap
): string {
  return (
    errorMessage(error, located?.operation?.systemName, located?.via) +
    alsoAt(located?.alternatives ?? [], map)
  );
}

export function errorMessage(
  error: { message: string; cause?: unknown; phase?: string; operationSystemName?: string },
  operation: string | undefined,
  via: readonly string[] | undefined
): string {
  const cause = error.cause instanceof Error ? error.cause.message : String(error.cause ?? '');
  const op = operation ?? error.operationSystemName;
  const where = `${error.phase ?? 'start'} operation${op ? ` ${op}` : ''}`;
  const path = via && via.length > 0 ? ` (in ${via.join(' → ')})` : '';
  return `${where}${path}: ${cause || error.message}`;
}

/**
 * The other operations that match the report: Eligius names only the
 * innermost operation (name and index), which can repeat in the call chain.
 */
export function alsoAt(alternatives: readonly EngineErrorCandidate[], map: EligianMap): string {
  const places = alternatives.flatMap(alternative => {
    const at = inFile(alternative.operation.location, map);
    if (!at) return [];
    const path = alternative.via.length > 0 ? ` (in ${alternative.via.join(' → ')})` : '';
    return [`${nodePath.basename(at.file)}:${at.line}:${at.column}${path}`];
  });
  return places.length > 0 ? ` [or at ${places.join(', ')}]` : '';
}

/** A location with its file (the compiled file when the map does not name one). */
export function inFile(
  location: SourceLocation | undefined,
  map: EligianMap
): (SourceLocation & { file: string }) | undefined {
  if (!location) return undefined;
  const file = location.file ?? map.source;
  return file ? { ...location, file } : undefined;
}

/** The source of the first `selectElement` with this literal selector. */
export function selectorLocation(
  config: IEngineConfiguration,
  map: EligianMap,
  selector: string
): SourceLocation | undefined {
  type Ops = readonly { systemName: string; operationData?: Record<string, unknown> }[];
  const actions: { id: string; startOperations: Ops; endOperations?: Ops }[] = [
    ...(config.actions as never[]),
    ...(config.initActions as never[]),
    ...config.timelines.flatMap(t => t.timelineActions as never[]),
  ];
  for (const action of actions) {
    for (const phase of ['start', 'end'] as const) {
      const ops = phase === 'start' ? action.startOperations : (action.endOperations ?? []);
      const index = ops.findIndex(
        op => op.systemName === 'selectElement' && op.operationData?.selector === selector
      );
      if (index >= 0) return map.actions[action.id]?.[phase][index]?.location;
    }
  }
  return undefined;
}
