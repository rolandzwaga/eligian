/**
 * Which element an operation is meant for, as the quick fixes read it from the source: the
 * selection in force at a call.
 */
import type { AstNode } from 'langium';
import { AstUtils } from 'langium';
import {
  type Expression,
  isOperationCall,
  isTimedEvent,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { operationListOwner } from '../utils/operation-list-owner.js';
import { operationListInfo, operationListOf } from '../utils/operation-lists.js';

export interface Selection {
  /**
   * - `with`: the `with` around the call
   * - `own-list`: a `selectElement` before the call, in its list or around it
   * - `sibling`: one in the other list of the pair (start and end block)
   * - `target`: the `target` of the event
   */
  readonly source: 'with' | 'own-list' | 'sibling' | 'target';
  /** The WithStatement, or the supplying selectElement call */
  readonly node?: AstNode;
  /** The selector as an expression; undefined for `target` and an unfinished call */
  readonly selector?: Expression;
  /** Its source text */
  readonly text: string;
}

/** The last `selectElement` in `statements`, also in a nested block. */
function lastSelectElement(statements: readonly OperationStatement[]): OperationCall | undefined {
  return statements
    .flatMap(statement => [...AstUtils.streamAst(statement)])
    .filter(isOperationCall)
    .filter(call => getOperationCallName(call) === 'selectElement')
    .pop();
}

const selectedBy = (source: 'own-list' | 'sibling', call: OperationCall): Selection => ({
  source,
  node: call,
  selector: call.args[0],
  text: call.args[0]?.$cstNode?.text ?? '""',
});

/** The selection in force at `call`, nearest first; undefined when nothing selects. */
export function selectionAt(call: OperationCall): Selection | undefined {
  const at = operationListOwner(call);
  if (!at) return undefined;

  // From the call outwards, through `with`, `if` and `for`
  for (let node: AstNode | undefined = call; node && node !== at.owner; node = node.$container) {
    const container = node.$container;
    const list = container && operationListOf(container, node.$containerProperty ?? '');
    const own = list && lastSelectElement(list.slice(0, list.indexOf(node as OperationStatement)));
    if (own) return selectedBy('own-list', own);
    if (isWithStatement(container)) {
      const { selector } = container;
      return { source: 'with', node: container, selector, text: selector?.$cstNode?.text ?? '""' };
    }
  }

  const pair = operationListInfo(at.owner, at.property)?.pair;
  const sibling = pair && lastSelectElement(operationListOf(at.owner, pair) ?? []);
  if (sibling) return selectedBy('sibling', sibling);

  const event = isTimedEvent(at.owner) ? at.owner : at.owner.$container;
  if (isTimedEvent(event) && event.target !== undefined) {
    return { source: 'target', text: JSON.stringify(event.target) };
  }
  return undefined;
}
