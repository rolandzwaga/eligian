/**
 * What the panel and the agent say to each other. The panel evaluates
 * `window.__ELIGIUS_DEVTOOLS_HOOK__.request(…)` in the page and gets JSON text back, so there is
 * no background script and no message bridge. The page can forge every answer: the panel checks
 * the shape (`parse…`) and shows page data as text only.
 */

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

export type AgentRequest =
  /** Also keeps the event log going: it stops when nobody polls */
  | { readonly type: 'poll'; readonly engine: number | null; readonly after: number }
  | { readonly type: 'describe'; readonly engine: number }
  | { readonly type: 'command'; readonly engine: number; readonly command: EngineCommand };

/** Broadcast about ten times a second while playing; the log keeps fewer of them */
export const TIME_EVENT = 'timeline-time';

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
  failure: nullable(object({ count: isNumber, message: isString })),
  hint: nullable(oneOf('unregistered', 'unsupported')),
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

export const parseDescription = (text: unknown) =>
  parse<readonly TimelineDescription[]>(text, isDescription);
