/**
 * What the panel and the agent say to each other. The panel evaluates
 * `window.__ELIGIUS_DEVTOOLS_HOOK__.request(…)` in the page and gets JSON text back, so there is
 * no background script and no message bridge. The page can forge every answer: the panel checks
 * the shape (`parse…`) and shows page data as text only.
 */

import type { ComparedState, PathKind } from './agent/dom-state.js';

export type PlayState = 'playing' | 'paused' | 'stopped';

export interface EngineSummary {
  readonly id: number;
  readonly label: string;
}

export interface EngineState {
  readonly timelineUri: string;
  readonly position: number;
  /** Unknown until the timeline's source reports it (media) */
  readonly duration: number | null;
  readonly playState: PlayState;
  readonly route: string | null;
}

export interface LoggedEvent {
  /** Counts up over all engines of the page */
  readonly seq: number;
  readonly engine: number;
  /** Milliseconds since the page started to load */
  readonly time: number;
  /** The engine's position when the event was broadcast */
  readonly position: number;
  readonly name: string;
  readonly topic: string | null;
  /** One readable text per argument */
  readonly args: readonly string[];
}

/** One property of the operation data, before and after an operation. */
export interface TracedValue {
  readonly key: string;
  /** Null when it was not there */
  readonly before: string | null;
  /** Null when it is not there any more, and while the operation runs or when it failed */
  readonly after: string | null;
  /** The program gives it to this operation; the others come from earlier operations */
  readonly own: boolean;
}

export interface TracedOperation {
  /** Counts up over all engines, in the order the operations start */
  readonly seq: number;
  /** Counts up over every change, so an operation that ends later is sent again */
  readonly revision: number;
  readonly engine: number;
  /** Milliseconds since the page started to load */
  readonly time: number;
  /** The timeline that was active when it started */
  readonly timeline: string;
  readonly position: number;
  /** One execution of an action's start or end operations */
  readonly run: number;
  /** The `startAction` or `endAction` that started the run, when it was recorded */
  readonly caller: number | null;
  /** 0 for what the engine, an event or a controller started */
  readonly depth: number;
  readonly actionId: string;
  readonly actionName: string;
  readonly phase: 'start' | 'end';
  readonly index: number;
  readonly name: string;
  /** `unfollowed`: it still ran when the recording stopped */
  readonly status: 'running' | 'done' | 'failed' | 'unfollowed';
  readonly error: string | null;
  readonly values: readonly TracedValue[];
}

/** One thing that is different in an element. */
export interface ElementChange {
  /** The attribute, or `text`, `content`, `inserted`, `removed` */
  readonly what: string;
  readonly text: string;
  /** How often it changed, from the first value to the last */
  readonly times: number;
}

/** What one operation did to an element. */
export interface ElementEntry {
  /** When it changed the element last, counted over all elements */
  readonly order: number;
  /** These two are null when several engines run and no operation did it */
  readonly timeline: string | null;
  readonly position: number | null;
  /** Null for what no operation did: a controller, a renderer, a script of the page */
  readonly operation: Pick<
    TracedOperation,
    'seq' | 'actionId' | 'actionName' | 'phase' | 'index' | 'name' | 'status' | 'error'
  > | null;
  /** The call in the timeline that led to it; null when it is in no called action */
  readonly calledFrom: Pick<TracedOperation, 'actionId' | 'actionName' | 'phase' | 'index'> | null;
  /** None when it had the element selected and no change was seen */
  readonly changes: readonly ElementChange[];
}

export interface ElementResponse {
  /** Another value after every page load */
  readonly session: string;
  /** How many there are */
  readonly engines: number;
  readonly recording: boolean;
  readonly build: string | null;
  /** The element that is chosen in the Elements panel, its history oldest first */
  readonly element: {
    readonly label: string;
    readonly entries: readonly ElementEntry[];
    /** Older entries were dropped */
    readonly missed: boolean;
  } | null;
}

export interface CommandFailure {
  /** Counts up, so the panel shows each failure once */
  readonly count: number;
  readonly message: string;
}

export interface PollResponse {
  /** Another value after every page load */
  readonly session: string;
  readonly engines: readonly EngineSummary[];
  /** The state of the requested engine; null when it is gone */
  readonly state: EngineState | null;
  readonly events: readonly LoggedEvent[];
  /** Events between `after` and the first one in `events` were dropped */
  readonly missed: boolean;
  readonly recording: boolean;
  /** The operations that started or changed since `revision`, by revision */
  readonly operations: readonly TracedOperation[];
  /** Operations the panel had not seen were dropped */
  readonly operationsMissed: boolean;
  /** The build of `eligian dev` this page runs; null for any other page */
  readonly build: string | null;
  readonly failure: CommandFailure | null;
  /** Why there is no engine, when the agent can tell */
  readonly hint: 'unregistered' | 'unsupported' | null;
}

export interface ActionDescription {
  readonly id: string;
  readonly name: string;
  /** What it does: the first selector and the actions or operations */
  readonly summary: string;
  readonly start: number;
  /** Null for an action without an end: it runs until the timeline is left */
  readonly end: number | null;
  readonly startOperations: readonly string[];
  readonly endOperations: readonly string[];
}

export interface RouteDescription {
  readonly name: string;
  readonly position: number;
}

export interface TimelineDescription {
  readonly uri: string;
  readonly type: string;
  readonly duration: number | null;
  readonly loop: boolean;
  readonly actions: readonly ActionDescription[];
  readonly routes: readonly RouteDescription[];
}

export type EngineCommand =
  | { readonly name: 'play' | 'pause' | 'stop' }
  | { readonly name: 'seek'; readonly timelineUri: string; readonly position: number }
  | { readonly name: 'step'; readonly direction: 1 | -1 }
  | { readonly name: 'navigate'; readonly route: string };

/** One path of a seek check, which the agent takes in the next page load. */
export interface CheckPlan {
  readonly id: string;
  /** Engines get the same number in every page load */
  readonly engine: number;
  readonly timeline: string;
  readonly path: PathKind;
  /** For the path `route`, which has one position */
  readonly route: string | null;
  readonly positions: readonly number[];
  /** Where `end-back` jumps back from */
  readonly end: number;
}

/** An operation of the program, by what the source index knows it by. */
export type OperationPlace = Pick<
  TracedOperation,
  'actionId' | 'actionName' | 'phase' | 'index' | 'name'
> & { readonly calledFrom: ElementEntry['calledFrom'] };

export interface CheckedState extends ComparedState {
  /**
   * The operation that last changed `class <name>`, `style`, `text` or `visible`, as an index into
   * the operations of the result; nothing for what no operation changed
   */
  readonly by: Readonly<Record<string, number>>;
}

export interface CheckResult {
  /** The elements that are compared: those of the layout with an id */
  readonly ids: readonly string[];
  /** By index in `ids`: the nearest element around it that is compared too */
  readonly parents: readonly (string | null)[];
  readonly states: readonly CheckedState[];
  readonly operations: readonly OperationPlace[];
  /** Per position and element an index into `states` */
  readonly visits: readonly { readonly position: number; readonly states: readonly number[] }[];
  /** Elements that kept changing while the engine was paused */
  /** What never came to rest: `card text` */
  readonly restless: readonly string[];
}

export interface CheckResponse {
  /** Another value after every page load */
  readonly session: string;
  /** The plan that this page load has; null when it has none */
  readonly id: string | null;
  readonly build: string | null;
  /** The positions that are done */
  readonly done: number;
  readonly failure: string | null;
  readonly result: CheckResult | null;
}

export type AgentRequest =
  /** Also keeps the event log going: it stops when nobody polls */
  | {
      readonly type: 'poll';
      readonly engine: number | null;
      readonly after: number;
      readonly revision: number;
    }
  /** The history of the element chosen in the Elements panel; also keeps the recording going */
  | { readonly type: 'element' }
  /** How far the path of a seek check is that this page load takes */
  | { readonly type: 'check' }
  /** Watch every operation of every engine; this goes on after a reload of the page */
  | { readonly type: 'record'; readonly on: boolean }
  /** The source index of a build; no answer until it is there */
  | { readonly type: 'sources'; readonly build: string }
  | { readonly type: 'describe'; readonly engine: number }
  | { readonly type: 'command'; readonly engine: number; readonly command: EngineCommand };

/** Index into `files`, line and column (both from 1) */
export type SourcePlace = readonly [file: number, line: number, column: number];

/** What `eligian dev` tells about a build (`packages/cli/src/dev/source-index.ts`). */
export interface SourceIndex {
  readonly version: 1;
  readonly files: readonly string[];
  readonly actions: Readonly<
    Record<
      string,
      {
        readonly at: SourcePlace | null;
        readonly start: readonly (SourcePlace | null)[];
        readonly end: readonly (SourcePlace | null)[];
      }
    >
  >;
  readonly marks: readonly {
    readonly name: string;
    readonly timeline: string;
    readonly position: number;
    readonly at: SourcePlace | null;
  }[];
}

/** In `sessionStorage` while the panel is open: after a reload the log starts with the first event */
export const LISTENING_KEY = 'eligius-devtools-listening';
/** The same for the recording: a reload then records from the first operation */
export const RECORDING_KEY = 'eligius-devtools-recording';

/** The plan of a seek check, for the next page load only */
export const CHECK_KEY = 'eligius-devtools-check';

/** Broadcast about ten times a second while playing; the log keeps fewer of them */
export const TIME_EVENT = 'timeline-time';

/**
 * Not events of the eventbus, but in the same list: what happens to the messages to and from other
 * presentations. One that arrives is the event `message`. The topic is the name of the message.
 */
export const MESSAGE_SENT = 'message-sent';
/** The first argument says why; so for {@link MESSAGE_REFUSED} */
export const MESSAGE_NOT_SENT = 'message-not-sent';
export const MESSAGE_REFUSED = 'message-refused';

type Shape = Record<string, (value: unknown) => boolean>;

const isString = (value: unknown) => typeof value === 'string';
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isBoolean = (value: unknown) => typeof value === 'boolean';
const nullable = (check: (value: unknown) => boolean) => (value: unknown) =>
  value === null || check(value);
const oneOf =
  (...values: readonly string[]) =>
  (value: unknown) =>
    values.includes(value as string);
const listOf = (check: (value: unknown) => boolean) => (value: unknown) =>
  Array.isArray(value) && value.every(check);
const object = (shape: Shape) => (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  Object.entries(shape).every(([key, check]) => check((value as Record<string, unknown>)[key]));

const isPollResponse = object({
  session: isString,
  engines: listOf(object({ id: isNumber, label: isString })),
  state: nullable(
    object({
      timelineUri: isString,
      position: isNumber,
      duration: nullable(isNumber),
      playState: oneOf('playing', 'paused', 'stopped'),
      route: nullable(isString),
    })
  ),
  events: listOf(
    object({
      seq: isNumber,
      engine: isNumber,
      time: isNumber,
      position: isNumber,
      name: isString,
      topic: nullable(isString),
      args: listOf(isString),
    })
  ),
  missed: isBoolean,
  recording: isBoolean,
  operations: listOf(
    object({
      seq: isNumber,
      revision: isNumber,
      engine: isNumber,
      time: isNumber,
      timeline: isString,
      position: isNumber,
      run: isNumber,
      caller: nullable(isNumber),
      depth: isNumber,
      actionId: isString,
      actionName: isString,
      phase: oneOf('start', 'end'),
      index: isNumber,
      name: isString,
      status: oneOf('running', 'done', 'failed', 'unfollowed'),
      error: nullable(isString),
      values: listOf(
        object({
          key: isString,
          before: nullable(isString),
          after: nullable(isString),
          own: isBoolean,
        })
      ),
    })
  ),
  operationsMissed: isBoolean,
  build: nullable(isString),
  failure: nullable(object({ count: isNumber, message: isString })),
  hint: nullable(oneOf('unregistered', 'unsupported')),
});

const isElementResponse = object({
  session: isString,
  engines: isNumber,
  recording: isBoolean,
  build: nullable(isString),
  element: nullable(
    object({
      label: isString,
      missed: isBoolean,
      entries: listOf(
        object({
          order: isNumber,
          timeline: nullable(isString),
          position: nullable(isNumber),
          operation: nullable(
            object({
              seq: isNumber,
              actionId: isString,
              actionName: isString,
              phase: oneOf('start', 'end'),
              index: isNumber,
              name: isString,
              status: oneOf('running', 'done', 'failed', 'unfollowed'),
              error: nullable(isString),
            })
          ),
          calledFrom: nullable(
            object({
              actionId: isString,
              actionName: isString,
              phase: oneOf('start', 'end'),
              index: isNumber,
            })
          ),
          changes: listOf(object({ what: isString, text: isString, times: isNumber })),
        })
      ),
    })
  ),
});

const isDescription = listOf(
  object({
    uri: isString,
    type: isString,
    duration: nullable(isNumber),
    loop: isBoolean,
    actions: listOf(
      object({
        id: isString,
        name: isString,
        summary: isString,
        start: isNumber,
        end: nullable(isNumber),
        startOperations: listOf(isString),
        endOperations: listOf(isString),
      })
    ),
    routes: listOf(object({ name: isString, position: isNumber })),
  })
);

const isCall = object({
  actionId: isString,
  actionName: isString,
  phase: oneOf('start', 'end'),
  index: isNumber,
});

const isCheckPlan = object({
  id: isString,
  engine: isNumber,
  timeline: isString,
  path: oneOf('linear', 'fresh', 'end-back', 'route'),
  route: nullable(isString),
  positions: listOf(isNumber),
  end: isNumber,
});

const isCheckResult = object({
  ids: listOf(isString),
  parents: listOf(nullable(isString)),
  states: listOf(
    object({
      classes: listOf(isString),
      text: isString,
      style: isString,
      visible: isBoolean,
      by: value =>
        typeof value === 'object' && value !== null && Object.values(value).every(isNumber),
    })
  ),
  operations: listOf(
    value => isCall(value) && object({ name: isString, calledFrom: nullable(isCall) })(value)
  ),
  visits: listOf(object({ position: isNumber, states: listOf(isNumber) })),
  restless: listOf(isString),
});

const isCheckResponse = object({
  session: isString,
  id: nullable(isString),
  build: nullable(isString),
  done: isNumber,
  failure: nullable(isString),
  result: nullable(isCheckResult),
});

const isPlace = nullable(
  value =>
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(number => Number.isInteger(number) && number >= 0)
);

const isSourceIndex = object({
  version: value => value === 1,
  files: listOf(isString),
  actions: value =>
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every(
      object({ at: isPlace, start: listOf(isPlace), end: listOf(isPlace) })
    ),
  marks: listOf(object({ name: isString, timeline: isString, position: isNumber, at: isPlace })),
});

function parse<T>(text: unknown, check: (value: unknown) => boolean): T | undefined {
  if (typeof text !== 'string') return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return check(value) ? (value as T) : undefined;
  } catch {
    return undefined;
  }
}

export const parsePollResponse = (text: unknown) => parse<PollResponse>(text, isPollResponse);

export const parseElementResponse = (text: unknown) =>
  parse<ElementResponse>(text, isElementResponse);

export const parseDescription = (text: unknown) =>
  parse<readonly TimelineDescription[]>(text, isDescription);

export const parseCheckPlan = (text: unknown) => parse<CheckPlan>(text, isCheckPlan);

export const parseCheckResponse = (text: unknown) => parse<CheckResponse>(text, isCheckResponse);

export const parseSourceIndex = (text: unknown) => parse<SourceIndex>(text, isSourceIndex);
