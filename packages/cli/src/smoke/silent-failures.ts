/**
 * What a presentation does in vain while it plays (spec 072, phase 10): Eligius does not fail on a
 * selector that matches nothing, a calculation that gives no number, global data that nothing set
 * or a broadcast that nobody listens to. The operation observer of Eligius says which operation
 * runs, so that each finding has its place in the source.
 */
import * as nodePath from 'node:path';
import type { EligianMap } from '@eligian/language';
import type {
  addGlobalsToOperation,
  IDevtoolsEngine,
  IOperationExecution,
  IOperationObserver,
  IOperationRun,
  TOperationData,
} from 'eligius';
import { inFile } from './engine-error-format.js';
import type { SmokeProblem } from './smoke-runner.js';

export interface SilentFailures {
  /** The observer of an engine that is played */
  readonly observerOf: (engine: IDevtoolsEngine) => IOperationObserver;
  /** Eligius said on the console that a selector matched nothing */
  readonly missed: (selector: string) => void;
}

/** What is measured is 0 in jsdom, so a calculation with it says nothing about a browser */
const MEASURES: ReadonlySet<string> = new Set([
  'getElementDimensions',
  'getScrollPosition',
  'isElementInViewport',
]);
/** These pass on what other operations did or read, and a condition may ask whether there is a value */
const PASSES_ON: ReadonlySet<string> = new Set(['startAction', 'endAction', 'requestAction']);
const CONDITIONS: ReadonlySet<string> = new Set(['when', 'evaluate']);

const GLOBAL = /^\$globaldata\.([^.]+)((?:\.[^.]+)*)$/i;

const isNoNumber = (value: unknown): boolean =>
  typeof value === 'number' && !Number.isFinite(value);

/** The chains to global data in a value, also in the objects and lists in it */
const globalsIn = (value: unknown): readonly string[] => {
  if (typeof value === 'string') return GLOBAL.test(value) ? [value] : [];
  if (typeof value !== 'object' || value === null) return [];
  const isPlain = Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype;
  return isPlain ? Object.values(value).flatMap(globalsIn) : [];
};

const at = (value: unknown, path: string): unknown =>
  path
    .split('.')
    .filter(part => part !== '')
    .reduce((of, part) => (of as Record<string, unknown> | null | undefined)?.[part], value);

export function silentFailures(
  map: EligianMap,
  {
    strict,
    hasHost,
    hasLayout,
    operations,
    readGlobals,
    report,
  }: {
    readonly strict: boolean;
    readonly hasHost: boolean;
    /** Without one, the elements are in a page that smoke does not have */
    readonly hasLayout: boolean;
    /** The names of the operations that the program uses */
    readonly operations: ReadonlySet<string>;
    readonly readGlobals: typeof addGlobalsToOperation;
    readonly report: (problem: SmokeProblem) => void;
  }
): SilentFailures {
  const reported = new Set<string>();
  const calculates = ![...MEASURES].some(name => operations.has(name));
  /** The operation that runs now, and in each run */
  let current: IOperationExecution | undefined;
  /** `broadcastEvent` runs: the first event is its own, and what follows is what that one caused */
  let broadcasts = false;
  const noNumbers = new WeakMap<IOperationRun, boolean>();

  const actionOf = ({ action }: IOperationRun) => map.actions[String(action.id)];
  const placeOf = (run: IOperationRun, index: number) =>
    // What the compiler wrote itself (`on click … navigate`) has the place of its action
    inFile(actionOf(run)?.[run.phase][index]?.location ?? actionOf(run)?.location, map);

  /** Where the program calls the action that the operation is in: that is often where the value comes from */
  const callOf = ({ caller }: IOperationRun): string => {
    if (!caller) return '';
    const place = placeOf(caller.run, caller.operationIndex);
    return caller.run.caller || !place
      ? callOf(caller.run)
      : ` (called at ${nodePath.basename(place.file)}:${place.line}:${place.column})`;
  };

  const found = (
    { run, index }: IOperationExecution,
    {
      code,
      severity = 'warning',
      message,
    }: Pick<SmokeProblem, 'code' | 'message'> & Partial<Pick<SmokeProblem, 'severity'>>
  ) => {
    const location = placeOf(run, index);
    const text = `${message}${callOf(run)}`;
    const key = `${code} ${location?.file}:${location?.line}:${location?.column} ${text}`;
    if (reported.has(key)) return;
    reported.add(key);
    report({ code, severity, message: text, ...(location && { location }) });
  };

  const checkGlobals = (execution: IOperationExecution) => {
    const { systemName, operationData } = execution.operation;
    if (CONDITIONS.has(systemName)) return;
    const names = systemName === 'addGlobalsToOperation' ? operationData?.globalProperties : [];
    const chains = [
      ...globalsIn(operationData),
      ...(Array.isArray(names) ? names.map(name => `$globaldata.${name}`) : []),
    ];
    for (const chain of chains) {
      const [, head, path] = GLOBAL.exec(chain) ?? [];
      if (!head) continue;
      const values = readGlobals.call(execution.scope, { globalProperties: [head] }) as Record<
        string,
        unknown
      >;
      if (at(values[head], path) !== undefined) continue;
      found(execution, {
        code: 'smoke-no-value',
        message: `'${chain}' has no value: nothing has set it at that moment`,
      });
    }
  };

  const checkNumbers = (execution: IOperationExecution, data: TOperationData) => {
    const { systemName } = execution.operation;
    // One that was there is reported where it came from
    if (!calculates || PASSES_ON.has(systemName) || noNumbers.get(execution.run)) return;
    const [key, value] = Object.entries(data).find(([, value]) => isNoNumber(value)) ?? [];
    if (key === undefined || !actionOf(execution.run)) return;
    found(execution, {
      code: 'smoke-not-a-number',
      message: `${systemName} gives ${String(value)}: one of its values is no number, or it divides by 0`,
    });
  };

  return {
    missed: selector => {
      if (current?.operation.systemName !== 'selectElement') return;
      if (!strict && !hasLayout) return;
      found(current, {
        code: 'smoke-selector-miss',
        severity: strict ? 'error' : 'warning',
        message: `selectElement("${selector}") matched no element`,
      });
    },
    observerOf: ({ eventbus }) => {
      let hostListens = false;
      eventbus.registerEventlistener({
        handleEvent: (eventName, eventTopic) => {
          if (!broadcasts || !current) return;
          broadcasts = false;
          if (hostListens) return;
          const { _getEventHandlers: handlersOf } = eventbus as unknown as {
            _getEventHandlers?: (name: string, topic?: string) => readonly unknown[];
          };
          if (!handlersOf || handlersOf.call(eventbus, eventName, eventTopic).length > 0) return;
          const topic = eventTopic ? ` with topic '${eventTopic}'` : '';
          found(current, {
            code: 'smoke-event-not-heard',
            message: `nobody listens to the event '${eventName}'${topic} at that moment`,
          });
        },
      });
      // What is registered from here on is the host module's, which may listen to everything
      if (hasHost) {
        const register = eventbus.registerEventlistener.bind(eventbus);
        eventbus.registerEventlistener = listener => {
          hostListens = true;
          return register(listener);
        };
      }
      return {
        beforeOperation: (execution, data) => {
          current = execution;
          broadcasts = execution.operation.systemName === 'broadcastEvent';
          noNumbers.set(execution.run, Object.values(data).some(isNoNumber));
          checkGlobals(execution);
        },
        afterOperation: (execution, data) => {
          current = undefined;
          checkNumbers(execution, data);
        },
        operationFailed: () => {
          current = undefined;
        },
      };
    },
  };
}
