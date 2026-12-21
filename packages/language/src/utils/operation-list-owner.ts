import type { AstNode } from 'langium';
import { isForStatement, isIfStatement, isWithStatement } from '../generated/ast.js';

/** The statement lists of `for`, `if` / `else` and `with`, which do not change the owner. */
const NESTING_PROPERTIES: ReadonlySet<string> = new Set(['body', 'thenOps', 'elseOps']);

/**
 * The nearest operation list holding `node`, looking through for / if / else / with.
 *
 * Returns the list's owner and the owner's property holding the list (for
 * example an `InlineEndableAction` and `'startOperations'`, or a `TimedEvent`
 * and `'action'` for a bare call), or `undefined` when no owner or property remains.
 */
export function operationListOwner(
  node: AstNode
): { readonly owner: AstNode; readonly property: string } | undefined {
  let property = node.$containerProperty;
  let owner = node.$container;
  while (
    owner &&
    (isForStatement(owner) || isIfStatement(owner) || isWithStatement(owner)) &&
    property !== undefined &&
    NESTING_PROPERTIES.has(property)
  ) {
    property = owner.$containerProperty;
    owner = owner.$container;
  }
  if (!owner || property === undefined) return undefined;
  return { owner, property };
}
