/**
 * Which action calls Typir checks as function calls, with a wrong argument as an error: the call of
 * an `at` event (also in its `for` / `if`) and of a `sequence` item. The parameter validator checks
 * the arguments everywhere else, and warns.
 */
import type { AstNode } from 'langium';
import { isStaggerBlock, type OperationCall } from '../../generated/ast.js';

const UNCHECKED_CONTAINERS: ReadonlySet<string> = new Set([
  'RegularActionDefinition',
  'EndableActionDefinition',
  'InlineEndableAction',
  'TimelineLifecycle',
]);

export function isCheckedAsFunctionCall(call: OperationCall): boolean {
  // `stagger … with action()` fills the first parameter with the current item, which Typir's
  // argument count does not know
  if (isStaggerBlock(call.$container) && call.$containerProperty === 'actionCall') return false;

  let current: AstNode | undefined = call.$container;
  while (current) {
    if (UNCHECKED_CONTAINERS.has(current.$type)) return false;
    if (current.$type === 'Timeline' || current.$type === 'TimedEvent') return true;
    current = current.$container;
  }
  return false;
}
