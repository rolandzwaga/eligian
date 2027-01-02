/**
 * The names that `@@` can have at a place in a program: the items of the loops and the
 * `stagger` around it, and what Eligius has on the scope of an operation (`IOperationScope`).
 * Completion offers them and the validator accepts them.
 */
import { type AstNode, AstUtils } from 'langium';
import { isStaggerBlock } from '../generated/ast.js';
import { loopsAround } from './loops.js';

export interface ScopeName {
  readonly name: string;
  readonly type: string;
  readonly description: string;
  /** `item`: in a `for` and in a `stagger` */
  readonly availableIn: 'item' | 'loop' | 'action' | 'always';
}

const ENGINE_NAMES: readonly ScopeName[] = [
  {
    name: 'loopIndex',
    type: 'number',
    description: 'Index of the current item (0-based)',
    availableIn: 'item',
  },
  {
    name: 'loopLength',
    type: 'number',
    description:
      'In a `for` loop the index of the last item (one less than the number of items); in a `stagger` the number of items',
    availableIn: 'item',
  },
  {
    name: 'loopStartIndex',
    type: 'number',
    description: 'Starting index of the loop',
    availableIn: 'loop',
  },
  {
    name: 'loopEndIndex',
    type: 'number',
    description: 'Ending index of the loop',
    availableIn: 'loop',
  },
  {
    name: 'currentIndex',
    type: 'number',
    description: 'Current execution index in the operation sequence',
    availableIn: 'always',
  },
  {
    name: 'currentItem',
    type: 'any',
    description: 'The current item of the innermost loop or `stagger`',
    availableIn: 'item',
  },
  {
    name: 'newIndex',
    type: 'number',
    description: 'New index after a loop iteration change',
    availableIn: 'loop',
  },
  {
    name: 'whenEvaluation',
    type: 'boolean',
    description: 'Result of the last when condition evaluation',
    availableIn: 'action',
  },
  {
    name: 'eventbus',
    type: 'IEventbus',
    description: 'Event bus instance for dispatching and listening to events',
    availableIn: 'always',
  },
  {
    name: 'operations',
    type: 'IResolvedOperation[]',
    description: 'Array of resolved operations in the current scope',
    availableIn: 'always',
  },
  {
    name: 'owner',
    type: 'any',
    description: 'Owner context object',
    availableIn: 'always',
  },
  {
    name: 'parent',
    type: 'IOperationScope',
    description: 'Parent operation scope',
    availableIn: 'always',
  },
  {
    name: 'variables',
    type: 'Record<string, unknown>',
    description: 'Custom variables defined in the current scope',
    availableIn: 'always',
  },
  {
    name: 'action',
    type: 'IAction',
    description: 'The action whose operations are running',
    availableIn: 'always',
  },
  {
    name: 'rootAction',
    type: 'IAction',
    description:
      'The outermost action of this run: the one the engine, an event or a controller started',
    availableIn: 'always',
  },
  {
    name: 'automatic',
    type: 'boolean',
    description: 'True when the engine started this run itself, false when a user or host code did',
    availableIn: 'always',
  },
  {
    name: 'bySeek',
    type: 'boolean',
    description: 'True when a seek started this run',
    availableIn: 'always',
  },
  {
    name: 'runId',
    type: 'number',
    description: 'The number of this run of the action',
    availableIn: 'always',
  },
  {
    name: 'services',
    type: 'IEngineServices',
    description: 'The services of the engine: actions, registered imports and the engine root',
    availableIn: 'always',
  },
];

const ENGINE_SCOPE_NAMES: ReadonlySet<string> = new Set(ENGINE_NAMES.map(({ name }) => name));

/** The JSON type of a value that the engine has on the scope; undefined for another name */
export const engineScopeType = (name: string): string | undefined =>
  ENGINE_NAMES.find(each => each.name === name)?.type;

/** Whether Eligius itself has `name` on the scope of an operation. */
export const isEngineScopeName = (name: string): boolean => ENGINE_SCOPE_NAMES.has(name);

const isInStagger = (node: AstNode): boolean =>
  AstUtils.getContainerOfType(node, isStaggerBlock) !== undefined;

/** The names of the items at `node`: of every loop around it, the innermost first, and of a `stagger`. */
export const itemNamesAt = (node: AstNode): string[] => [
  ...new Set([
    ...loopsAround(node).map(({ itemName }) => itemName),
    ...(isInStagger(node) ? ['item'] : []),
  ]),
];

/** Every name that can come after `$scope.` at `node`, whether it has a value there or not. */
export const scopeNamesAt = (node: AstNode): string[] => [
  ...new Set(['item', ...itemNamesAt(node), ...ENGINE_SCOPE_NAMES]),
];

/** What Eligius has on the scope that has a value at `node`. */
export function engineNamesAt(node: AstNode, isInsideAction: boolean): readonly ScopeName[] {
  const isInsideLoop = loopsAround(node).length > 0;
  const available: Readonly<Record<ScopeName['availableIn'], boolean>> = {
    always: true,
    action: isInsideAction,
    loop: isInsideLoop,
    item: isInsideLoop || isInStagger(node),
  };
  return ENGINE_NAMES.filter(({ availableIn }) => available[availableIn]);
}
