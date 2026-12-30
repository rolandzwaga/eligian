/**
 * What a `for` or `if` event ends. A call of an endable action is started and ended with its
 * range: `at 0s..2s hi("#a")`. In `at 0s..2s for (id in ids) { hi(@@id) }` the loop runs again at
 * the end, for the calls that end alone. A call that may not have run is not ended: one in an `if`,
 * whose condition can have changed, or one in a loop that `break` or `continue` cuts short.
 */
import { AstUtils } from 'langium';
import {
  type ForStatement,
  type IfStatement,
  isBreakStatement,
  isContinueStatement,
  isForStatement,
  isOperationCall,
  isVariableDeclaration,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
} from '../generated/ast.js';
import { operationCallsIn } from './operation-lists.js';

/** Whether a call is one of an endable action. */
export type IsEndableCall = (call: OperationCall) => boolean;

export interface EventLoopEnds {
  /** The endable calls that end with the range */
  readonly ended: readonly OperationCall[];
  /** The endable calls that start and stay */
  readonly notEnded: readonly OperationCall[];
}

const cutsShort = (loop: ForStatement): boolean =>
  loop.body
    .flatMap(statement => [...AstUtils.streamAst(statement)])
    .some(node => isBreakStatement(node) || isContinueStatement(node));

function endedCalls(statement: OperationStatement): OperationCall[] {
  if (isOperationCall(statement)) return [statement];
  if (isWithStatement(statement)) return statement.body.flatMap(endedCalls);
  if (isForStatement(statement) && !cutsShort(statement)) return statement.body.flatMap(endedCalls);
  return [];
}

export function eventLoopEnds(
  event: ForStatement | IfStatement,
  isEndable: IsEndableCall
): EventLoopEnds {
  const ended = endedCalls(event).filter(isEndable);
  return {
    ended,
    notEnded: operationCallsIn([event]).filter(call => isEndable(call) && !ended.includes(call)),
  };
}

/** The statements in `event` that the end has no use for: all but `ended` and the constants. */
export function statementsWithoutEnd(
  event: ForStatement,
  ended: readonly OperationCall[]
): ReadonlySet<OperationStatement> {
  const leaveOut = (statement: OperationStatement): OperationStatement[] => {
    if (isVariableDeclaration(statement)) return [];
    if (!operationCallsIn([statement]).some(call => ended.includes(call))) return [statement];
    return isForStatement(statement) || isWithStatement(statement)
      ? statement.body.flatMap(leaveOut)
      : [];
  };
  return new Set(event.body.flatMap(leaveOut));
}
