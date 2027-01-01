/** Actions that are too big to follow (spec 069 phase 4), and how big each action and timeline is. */
import type { AstNode } from 'langium';
import {
  type ActionDefinition,
  type EventActionDefinition,
  isActionDefinition,
  isEndableActionDefinition,
  isEventActionDefinition,
  isForStatement,
  isIfStatement,
  isOperationCall,
  isWithStatement,
  type OperationStatement,
} from '../generated/ast.js';
import { listed, nameOf } from './places.js';
import type { Rule } from './rule.js';

/** What is still easy to follow (D16) */
const MOST = { operations: 25, nesting: 3, parameters: 5 } as const;

export type AnyAction = ActionDefinition | EventActionDefinition;
export const isAnyAction = (node: AstNode): node is AnyAction =>
  isActionDefinition(node) || isEventActionDefinition(node);

export interface ActionSize {
  /** Operation and action calls, also those in a `for`, `if` or `with` */
  readonly operations: number;
  /** How deep a `for`, `if` or `with` is in another one */
  readonly nesting: number;
  readonly parameters: number;
}

type Count = Pick<ActionSize, 'operations' | 'nesting'>;
const together = (counts: readonly Count[]): Count => ({
  operations: counts.reduce((sum, { operations }) => sum + operations, 0),
  nesting: Math.max(0, ...counts.map(({ nesting }) => nesting)),
});
const deeper = ({ operations, nesting }: Count): Count => ({ operations, nesting: nesting + 1 });

const countAll = (statements: readonly OperationStatement[]) => together(statements.map(countOf));

function countOf(statement: OperationStatement): Count {
  if (isOperationCall(statement)) return { operations: 1, nesting: 0 };
  if (isForStatement(statement) || isWithStatement(statement)) {
    return deeper(countAll(statement.body));
  }
  if (!isIfStatement(statement)) return { operations: 0, nesting: 0 };
  const { thenOps, elseOps } = statement;
  const then = deeper(countAll(thenOps));
  // `else if` is the next choice, not one in another
  const isNextChoice = elseOps.length === 1 && isIfStatement(elseOps[0]);
  return together([
    then,
    isNextChoice
      ? countAll(elseOps)
      : elseOps.length > 0
        ? deeper(countAll(elseOps))
        : countAll([]),
  ]);
}

export const sizeOf = (action: AnyAction): ActionSize => ({
  ...(isEndableActionDefinition(action)
    ? together([countAll(action.startOperations), countAll(action.endOperations)])
    : countAll(action.operations)),
  parameters: action.parameters.length,
});

export const largeAction: Rule = {
  code: 'large-action',
  severity: 'info',
  find: ({ nodes }) =>
    nodes.filter(isAnyAction).flatMap(action => {
      const { operations, nesting, parameters } = sizeOf(action);
      const reasons = [
        ...(operations > MOST.operations
          ? [`has ${operations} operations (more than ${MOST.operations})`]
          : []),
        ...(nesting > MOST.nesting
          ? [`is nested ${nesting} deep (more than ${MOST.nesting})`]
          : []),
        ...(parameters > MOST.parameters
          ? [`has ${parameters} parameters (more than ${MOST.parameters})`]
          : []),
      ];
      return reasons.length === 0
        ? []
        : [
            {
              message: `The action '${action.name}' ${listed(reasons)}: smaller actions are easier to follow`,
              at: nameOf(action),
            },
          ];
    }),
};
