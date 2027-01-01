/**
 * What the operations of a presentation did, in the form a coding agent reads (spec 062 phase 5):
 * the operations with their data before and after, or the history of an element. `eligian_smoke`
 * records them in its child process, `eligian_inspect` in the browser; both answer in this shape.
 */
import {
  type ElementEntry,
  type TracedOperation,
  whatDroppedSelection,
} from '@eligian/devtools/agent';
import { Result, Schema } from 'effect';
import { displayPath } from '../check/reporters.js';
import type { SourceIndex } from '../dev/source-index.js';

const DEFAULT_LIMIT = 50;
/** Two positions this close are the same one (seconds) */
const TOLERANCE = 0.001;

/** Which operations or changes to show; everything given has to hold. */
export const TraceFilter = Schema.Struct({
  timeline: Schema.optionalKey(Schema.String),
  /** Seconds */
  from: Schema.optionalKey(Schema.Finite),
  to: Schema.optionalKey(Schema.Finite),
  action: Schema.optionalKey(Schema.String),
  operation: Schema.optionalKey(Schema.String),
  failed: Schema.optionalKey(Schema.Boolean),
  /** A selector: the history of what it matches, instead of the operations */
  element: Schema.optionalKey(Schema.String),
  /** The last so many are shown */
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(500))
  ),
});
export type TraceFilter = typeof TraceFilter.Type;

/** The filter of `eligian smoke --trace`, or why it is none. */
export function parseTraceFilter(text: string): TraceFilter | { readonly message: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return { message: `not JSON (${error instanceof Error ? error.message : error})` };
  }
  const parsed = Schema.decodeUnknownResult(TraceFilter)(json, { onExcessProperty: 'error' });
  return Result.isSuccess(parsed) ? parsed.success : { message: String(parsed.failure) };
}

/** `file:line:column`, from the project's directory */
export const Place = Schema.optionalKey(Schema.String);
export const Call = Schema.Struct({ action: Schema.String, at: Place });

const Operation = Schema.Struct({
  /** Counts up in the order they started */
  seq: Schema.Int,
  timeline: Schema.String,
  position: Schema.Finite,
  action: Schema.String,
  phase: Schema.Literals(['start', 'end']),
  operation: Schema.String,
  at: Place,
  /** The call that started the action, when another action did */
  calledFrom: Schema.optionalKey(Call),
  /** Left out when it is done; `unfollowed`: it still ran when the recording stopped */
  status: Schema.optionalKey(Schema.Literals(['running', 'failed', 'unfollowed'])),
  error: Schema.optionalKey(Schema.String),
  /**
   * What the program gave it, the selected element and what it changed. A text for a value that
   * stayed the same
   */
  data: Schema.Record(
    Schema.String,
    Schema.Union([
      Schema.String,
      Schema.Struct({
        before: Schema.NullOr(Schema.String),
        after: Schema.NullOr(Schema.String),
      }),
    ])
  ),
  /** Of a failed operation without a selected element: what took it away */
  selectionLostBy: Schema.optionalKey(
    Schema.Struct({ seq: Schema.Int, operation: Schema.String, action: Schema.String, at: Place })
  ),
});

const Change = Schema.Struct({
  timeline: Schema.optionalKey(Schema.String),
  position: Schema.optionalKey(Schema.Finite),
  /** Null for what no operation did: a controller, a renderer, a script of the page */
  operation: Schema.NullOr(Schema.String),
  seq: Schema.optionalKey(Schema.Int),
  action: Schema.optionalKey(Schema.String),
  phase: Schema.optionalKey(Schema.Literals(['start', 'end'])),
  at: Place,
  calledFrom: Schema.optionalKey(Call),
  status: Schema.optionalKey(Schema.Literals(['running', 'failed', 'unfollowed'])),
  changes: Schema.Array(Schema.String),
});

export const Trace = Schema.Struct({
  /** How many match the filter; the last `limit` of them are here */
  total: Schema.Int,
  operations: Schema.optionalKey(Schema.Array(Operation)),
  elements: Schema.optionalKey(
    Schema.Array(Schema.Struct({ element: Schema.String, history: Schema.Array(Change) }))
  ),
  /** The oldest were dropped */
  missed: Schema.optionalKey(Schema.Boolean),
});
export type Trace = typeof Trace.Type;

export interface RecordedElement {
  readonly label: string;
  readonly entries: readonly ElementEntry[];
  readonly missed: boolean;
}

export interface Recorded {
  /** In the order they started */
  readonly operations: readonly TracedOperation[];
  readonly missed: boolean;
  /** For a filter with `element` */
  readonly elements?: readonly RecordedElement[];
  /** Null when the places are not known */
  readonly sources: SourceIndex | null;
  /** The directory the places start from */
  readonly cwd: string;
  /** The name of a timeline in the source */
  readonly timelineName?: (uri: string) => string;
}

type Located = Pick<TracedOperation, 'actionId' | 'actionName' | 'phase' | 'index'>;

/** Where operations are written: the place of one, and of one with the action it is in. */
export function createPlaces({ sources, cwd }: Pick<Recorded, 'sources' | 'cwd'>) {
  // A map: the action ids can come from a page
  const actions = new Map(Object.entries(sources?.actions ?? {}));

  const placeOf = ({ actionId, phase, index }: Located) => {
    const action = actions.get(actionId);
    if (!sources || !action) return {};
    const place = action[phase][index] ?? action.at;
    if (!place) return {};
    const [file, line, column] = place;
    return { at: `${displayPath(sources.files[file], cwd)}:${line}:${column}` };
  };
  const callOf = (call: Located) => ({ action: call.actionName, ...placeOf(call) });
  return { placeOf, callOf };
}

export function describeTrace(recorded: Recorded, filter: TraceFilter): Trace {
  const { operations, timelineName = uri => uri } = recorded;
  const limit = filter.limit ?? DEFAULT_LIMIT;
  const { placeOf, callOf } = createPlaces(recorded);

  const isWanted = (
    when: { readonly timeline: string | null; readonly position: number | null },
    operation: Pick<TracedOperation, 'actionName' | 'name' | 'status'> | null
  ) => {
    const { timeline, from, to, action, failed } = filter;
    const { position } = when;
    const inTimeline =
      timeline === undefined ||
      (when.timeline !== null && [when.timeline, timelineName(when.timeline)].includes(timeline));
    return (
      inTimeline &&
      (from === undefined || (position !== null && position >= from - TOLERANCE)) &&
      (to === undefined || (position !== null && position <= to + TOLERANCE)) &&
      (action === undefined || operation?.actionName === action) &&
      (filter.operation === undefined || operation?.name === filter.operation) &&
      (failed !== true || operation?.status === 'failed')
    );
  };

  const describeOperation = (operation: TracedOperation): typeof Operation.Type => {
    const { seq, timeline, position, actionName, phase, name, caller, error } = operation;
    const calledBy = operations.find(item => item.seq === caller);
    const lostBy =
      operation.status === 'failed' ? whatDroppedSelection(operations, operation) : undefined;
    return {
      seq,
      timeline: timelineName(timeline),
      position,
      action: actionName,
      phase,
      operation: name,
      ...placeOf(operation),
      ...(calledBy ? { calledFrom: callOf(calledBy) } : {}),
      ...statusOf(operation),
      ...(error === null ? {} : { error }),
      data: dataOf(operation),
      ...(lostBy
        ? { selectionLostBy: { seq: lostBy.seq, operation: lostBy.name, ...callOf(lostBy) } }
        : {}),
    };
  };

  const describeChange = (entry: ElementEntry): typeof Change.Type => {
    const { timeline, position, operation, calledFrom, changes } = entry;
    return {
      ...(timeline === null ? {} : { timeline: timelineName(timeline) }),
      ...(position === null ? {} : { position }),
      operation: operation?.name ?? null,
      ...(operation
        ? {
            seq: operation.seq,
            phase: operation.phase,
            ...callOf(operation),
            ...statusOf(operation),
          }
        : {}),
      ...(calledFrom ? { calledFrom: callOf(calledFrom) } : {}),
      changes: changes.map(
        ({ what, text, times }) => `${what}: ${text}${times > 1 ? ` (${times} times)` : ''}`
      ),
    };
  };

  if (recorded.elements) {
    let total = 0;
    const elements = recorded.elements.map(({ label, entries }) => {
      const wanted = entries.filter(entry => isWanted(entry, entry.operation));
      total += wanted.length;
      return { element: label, history: wanted.slice(-limit).map(describeChange) };
    });
    const missed = recorded.elements.some(element => element.missed);
    return { total, elements, ...(missed ? { missed } : {}) };
  }
  const candidates = filter.failed === true ? firstFailures(operations) : operations;
  const wanted = candidates.filter(operation => isWanted(operation, operation));
  return {
    total: wanted.length,
    operations: wanted.slice(-limit).map(describeOperation),
    ...(recorded.missed ? { missed: true } : {}),
  };
}

/** A failure in a called action also fails every call that led to it: only the first one is news. */
export function firstFailures(operations: readonly TracedOperation[]): readonly TracedOperation[] {
  const failed = operations.filter(({ status }) => status === 'failed');
  const passedOn = new Set(failed.map(({ caller }) => caller));
  return failed.filter(({ seq }) => !passedOn.has(seq));
}

const statusOf = ({ status }: Pick<TracedOperation, 'status'>) =>
  status === 'done' ? {} : { status };

/** Without the values that are only passing through. */
function dataOf({ values, status }: TracedOperation): (typeof Operation.Type)['data'] {
  const data = new Map<string, string | { before: string | null; after: string | null }>();
  for (const { key, before, after, own } of values) {
    // The engine's own object, from `requestAction` to `startAction`
    if (key === 'actionInstance') continue;
    if (status === 'done' && before !== after) data.set(key, { before, after });
    else if (own || key === 'selectedElement') data.set(key, before ?? '');
  }
  return Object.fromEntries(data);
}
