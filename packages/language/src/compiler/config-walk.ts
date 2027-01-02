/**
 * What compiled operation lists do, the way the engine does it: the one walker for everything that
 * reads a configuration. It follows `requestAction` + `startAction` (`endAction`) into the start
 * (end) operations of `config.actions`, with the operationData of the call filled in. It gives
 * every operation that runs, and apart from them the effects on elements: controllers, classes,
 * texts, styles and attributes. Calls it cannot follow are in `unresolved`.
 */

import { classNamesIn } from '../css/selector-validation.js';

export type OperationData = Readonly<Record<string, unknown>>;
export interface WalkedOperation {
  readonly systemName: string;
  readonly operationData?: OperationData;
}

/** One effect the walker saw; `at` is the index of the top-level operation that led to it. */
export type WalkEvent =
  | {
      readonly kind: 'controller-added';
      readonly selector: unknown;
      readonly controller: unknown;
      /** The `addControllerToElement` operation data, `$operationdata` references resolved */
      readonly data: OperationData;
      readonly at: number;
    }
  | {
      readonly kind: 'controller-removed';
      readonly selector: unknown;
      readonly controller: unknown;
      readonly at: number;
    }
  | {
      readonly kind: 'class-added' | 'class-removed' | 'class-toggled';
      readonly selector: unknown;
      readonly className: unknown;
      readonly at: number;
    }
  | {
      /** `content-removed`: `clearElement` or `removeElement` */
      readonly kind: 'text-set' | 'style-set' | 'attributes-set' | 'content-removed';
      /** The operation that does it: two of them set a text */
      readonly operation: string;
      readonly selector: unknown;
      /** What is set: `{ text }`, or the style properties or attributes; empty when not literal */
      readonly values: OperationData;
      readonly at: number;
    };

/** An action the walker can descend into: `startAction` runs its start, `endAction` its end. */
export interface ActionBody {
  readonly startOperations: readonly WalkedOperation[];
  readonly endOperations?: readonly WalkedOperation[];
}

/** An operation that runs. Not the calls that the walker follows: those are their operations. */
export interface PerformedOperation {
  readonly name: string;
  /** Its operationData, `$operationdata` references resolved */
  readonly data: OperationData;
  /** What is selected after it */
  readonly selector: unknown;
  /** As in `WalkEvent` */
  readonly at: number;
}

export interface WalkResult {
  readonly operations: readonly PerformedOperation[];
  readonly events: readonly WalkEvent[];
  /** Calls the walker could not follow: unknown action names, nesting deeper than 20 */
  readonly unresolved: readonly string[];
}

const OPERATION_DATA_PREFIX = '$operationdata.';
const MAX_DEPTH = 20;

const CLASS_EVENTS = {
  addClass: 'class-added',
  removeClass: 'class-removed',
  toggleClass: 'class-toggled',
} as const;

/** The operations that set other state of an element: the event, and the property with the values. */
const STATE_EVENTS = {
  setElementContent: { kind: 'text-set', object: 'template' },
  setElementText: { kind: 'text-set', object: 'text' },
  setStyle: { kind: 'style-set', object: 'properties' },
  setElementAttributes: { kind: 'attributes-set', object: 'attributes' },
  clearElement: { kind: 'content-removed', object: undefined },
  removeElement: { kind: 'content-removed', object: undefined },
} as const;

/** `$operationdata.<name>` references, resolved deeply against `data`; other values unchanged. */
export function resolveOperationData(value: unknown, data: OperationData): unknown {
  if (typeof value === 'string' && value.startsWith(OPERATION_DATA_PREFIX)) {
    return data[value.slice(OPERATION_DATA_PREFIX.length)];
  }
  if (Array.isArray(value)) return value.map(item => resolveOperationData(item, data));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, resolveOperationData(item, data)])
    );
  }
  return value;
}

/**
 * An operation's property: its own operationData's, else the data's. An action parameter named
 * like the property reaches the operation by name, through the data: `selectElement(selector)`
 * in `action unclick(selector: string)` compiles to operationData null.
 */
function property(own: OperationData, key: string, data: OperationData): unknown {
  return resolveOperationData(key in own ? own[key] : data[key], data);
}

interface WalkState {
  readonly actions: ReadonlyMap<string, ActionBody>;
  readonly operations: PerformedOperation[];
  readonly events: WalkEvent[];
  readonly unresolved: Set<string>;
}

/** `addClass("a b")` is two classes, which two calls of `removeClass` may remove */
const classNames = (value: unknown): readonly unknown[] =>
  typeof value === 'string' ? classNamesIn(value) : [value];

/**
 * Walks one operation list. A started action runs on a copy of the caller's data plus its
 * arguments, with the caller's selection; nothing flows back. `at` is fixed below the top level.
 */
function walk(
  operations: readonly WalkedOperation[],
  state: WalkState,
  start: { readonly data: OperationData; readonly selector: unknown },
  depth: number,
  at: number | undefined
): void {
  let data: Record<string, unknown> = { ...start.data };
  let selector = start.selector;
  let controller: unknown;
  let requested: string | undefined;
  operations.forEach((operation, index) => {
    const position = at ?? index;
    const own = operation.operationData ?? {};
    // Before the operation changes the data
    const filledIn = resolveOperationData(own, data) as OperationData;
    switch (operation.systemName) {
      case 'selectElement':
        selector = property(own, 'selector', data);
        break;
      case 'setOperationData': {
        const set = resolveOperationData(own.properties ?? {}, data) as OperationData;
        // With `override` the selected element goes too: it is operation data
        if (own.override === true) selector = undefined;
        data = own.override === true ? { ...set } : { ...data, ...set };
        break;
      }
      case 'evaluate':
        // What an expression gives is only known while playing, as for any other chain
        for (const name of Object.keys((own.expressions as object | undefined) ?? {})) {
          data = { ...data, [name]: `$operationdata.${name}` };
        }
        break;
      case 'clearOperationData': {
        const { properties } = own;
        if (Array.isArray(properties)) {
          data = Object.fromEntries(
            Object.entries(data).filter(([name]) => !properties.includes(name))
          );
        } else {
          data = {};
          selector = undefined;
        }
        break;
      }
      case 'getControllerInstance':
        controller = property(own, 'systemName', data);
        break;
      case 'addControllerToElement':
        state.events.push({
          kind: 'controller-added',
          selector,
          controller,
          data: filledIn,
          at: position,
        });
        break;
      case 'removeControllerFromElement':
        state.events.push({
          kind: 'controller-removed',
          selector,
          controller: property(own, 'controllerName', data),
          at: position,
        });
        break;
      case 'addClass':
      case 'removeClass':
      case 'toggleClass':
        for (const className of classNames(property(own, 'className', data))) {
          state.events.push({
            kind: CLASS_EVENTS[operation.systemName],
            selector,
            className,
            at: position,
          });
        }
        break;
      case 'setElementContent':
      case 'setElementText':
      case 'setStyle':
      case 'setElementAttributes':
      case 'clearElement':
      case 'removeElement': {
        const { kind, object } = STATE_EVENTS[operation.systemName];
        const set = object === undefined ? undefined : property(own, object, data);
        const values = kind === 'text-set' ? { text: set } : set;
        state.events.push({
          kind,
          operation: operation.systemName,
          selector,
          values: typeof values === 'object' && values !== null ? (values as OperationData) : {},
          at: position,
        });
        break;
      }
      case 'requestAction':
        requested = String(resolveOperationData(own.systemName, data));
        break;
      case 'startAction':
      case 'endAction': {
        const name = requested;
        requested = undefined;
        const action = name === undefined ? undefined : state.actions.get(name);
        if (name === undefined || action === undefined || depth >= MAX_DEPTH) {
          state.unresolved.add(name ?? `${operation.systemName} without requestAction`);
          break;
        }
        const body =
          operation.systemName === 'startAction'
            ? action.startOperations
            : (action.endOperations ?? []);
        const args = own.actionOperationData ?? data.actionOperationData ?? {};
        const callee: Record<string, unknown> = {
          ...data,
          ...(resolveOperationData(args, data) as OperationData),
        };
        delete callee.actionOperationData;
        walk(body, state, { data: callee, selector }, depth + 1, position);
        return;
      }
    }
    if (operation.systemName === 'requestAction') return;
    state.operations.push({
      name: operation.systemName,
      data: filledIn,
      selector,
      at: position,
    });
  });
}

/**
 * Walks an operation list as the engine runs it, with a copy of the caller's data plus the
 * arguments in every action that it calls; nothing flows back. `actions`: action name → body.
 */
export function walkOperations(
  operations: readonly WalkedOperation[],
  actions: ReadonlyMap<string, ActionBody>
): WalkResult {
  const state: WalkState = { actions, operations: [], events: [], unresolved: new Set() };
  walk(operations, state, { data: {}, selector: undefined }, 0, undefined);
  return { operations: state.operations, events: state.events, unresolved: [...state.unresolved] };
}
