/**
 * Which actions a call starts: the one it calls, and those it lists by name for a controller that
 * starts them later, as in
 * `addController("DOMEventListenerController" | "KeyboardController", …, ["a", "end:b"])`.
 * The one reading of such a list, for the compiler, the validators and the analyses.
 */
import {
  type ActionDefinition,
  type Expression,
  isArrayLiteral,
  isStringLiteral,
  type OperationCall,
  type StringLiteral,
} from '../generated/ast.js';
import { getOperationCallName } from './operation-call-utils.js';

/** Which operations of an endable action run. */
export type ActionPhase = 'start' | 'end';

/** What an action that a controller starts is called in the list of the controller. */
export interface ListedActionName {
  readonly name: string;
  readonly phase: ActionPhase;
}

const END_PREFIX = 'end:';

/** `end:glow` is the end of `glow`. */
export const listedActionName = (text: string): ListedActionName =>
  text.startsWith(END_PREFIX)
    ? { name: text.slice(END_PREFIX.length), phase: 'end' }
    : { name: text, phase: 'start' };

/** `text`, as in a list, with the name that `rename` gives the action. */
export const renameListedAction = (text: string, rename: (name: string) => string): string => {
  const { name, phase } = listedActionName(text);
  return `${phase === 'end' ? END_PREFIX : ''}${rename(name)}`;
};

/** The controllers that start actions by name, all with the same order of parameters. */
export const DOM_EVENT_CONTROLLER = 'DOMEventListenerController';
export const KEYBOARD_CONTROLLER = 'KeyboardController';
const ACTION_CONTROLLERS: ReadonlySet<string> = new Set([
  DOM_EVENT_CONTROLLER,
  KEYBOARD_CONTROLLER,
]);

/** One action in the list of a controller. */
export interface ListedAction extends ListedActionName {
  readonly element: StringLiteral;
}

/** The call that gives a controller its list of actions. */
export interface ActionList {
  readonly controller: string;
  /** In order; undefined where the name is not known here */
  readonly actions: readonly (ListedAction | undefined)[];
  /** What the actions get, besides what the controller provides */
  readonly data: Expression | undefined;
}

/** The list in `call`, or undefined when it has none that can be read. */
export function actionListOf(call: OperationCall): ActionList | undefined {
  if (getOperationCallName(call) !== 'addController') return undefined;
  const [controller, , actions, data] = call.args;
  if (!isStringLiteral(controller) || !ACTION_CONTROLLERS.has(controller.value)) return undefined;
  if (!isArrayLiteral(actions)) return undefined;
  return {
    controller: controller.value,
    actions: actions.elements.map(element =>
      isStringLiteral(element) ? { element, ...listedActionName(element.value) } : undefined
    ),
    data,
  };
}

/** The names of the actions that `call` starts; what it calls can also be an operation. */
export const namesStartedBy = (call: OperationCall): string[] =>
  [
    getOperationCallName(call),
    ...(actionListOf(call)?.actions ?? []).map(action => action?.name),
  ].filter(name => name !== undefined && name !== '') as string[];

/** The actions that `call` starts, as `find` finds them in the scope of the call. */
export const actionsStartedBy = (
  call: OperationCall,
  find: (name: string) => ActionDefinition | undefined
): ActionDefinition[] => namesStartedBy(call).flatMap(name => find(name) ?? []);
