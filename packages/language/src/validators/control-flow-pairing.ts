import { findFlowControlProblems } from 'eligius/metadata';
import type { AstNode, ValidationAcceptor } from 'langium';
import { isOperationCall, type OperationStatement } from '../generated/ast.js';
import { formatValidationMessage } from '../utils/error-builder.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { operationListsOf } from '../utils/operation-lists.js';
import { diagnosticCode } from './codes.js';

const HINT =
  'Write `if (…) { … } else { … }` or `for (… in …) { … }`: they close their blocks themselves';

/**
 * These may stand in a nested list of their own (`for … { if (…) { breakForEach() } }`), which
 * the rules for one list do not see.
 */
const LEAVES_A_LOOP: ReadonlySet<string> = new Set(['breakForEach', 'continueForEach']);

/**
 * Check with the rules of Eligius that the raw `when` / `otherwise` / `endWhen` and `forEach` /
 * `endForEach` calls of an operation list are closed and nest, and those of every list in it. Each
 * `if`, `for` and `with` closes itself, so every list must balance on its own. A problem is
 * reported on its call.
 */
export function reportControlFlowPairing(
  operations: readonly OperationStatement[] | undefined,
  accept: ValidationAcceptor
): void {
  const statements = operations ?? [];
  const names = statements.map(statement => {
    const name = isOperationCall(statement) ? getOperationCallName(statement) : undefined;
    return name === undefined || LEAVES_A_LOOP.has(name) ? '' : name;
  });
  for (const { index, message } of findFlowControlProblems(names)) {
    accept('error', formatValidationMessage(message, HINT), {
      node: statements[index] as AstNode,
      code: diagnosticCode('control_flow'),
    });
  }
  for (const statement of statements) {
    for (const list of operationListsOf(statement)) {
      reportControlFlowPairing(list.statements, accept);
    }
  }
}
