import { findFlowControlProblems } from 'eligius/metadata';
import type { AstNode, ValidationAcceptor } from 'langium';
import { isForStatement, isOperationCall, type OperationStatement } from '../generated/ast.js';
import { formatValidationMessage } from '../utils/error-builder.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { operationListsOf } from '../utils/operation-lists.js';
import { type DiagnosticCode, diagnosticCode } from './codes.js';

const HINT =
  'Write `if (…) { … } else { … }` or `for (… in …) { … }`: they close their blocks themselves';

/**
 * These may stand in a nested list of their own (`for … { if (…) { breakForEach() } }`), which
 * the rules for one list do not see: they are checked here.
 */
const LEAVES_A_LOOP: ReadonlyMap<string, DiagnosticCode> = new Map([
  ['breakForEach', 'break-outside-loop'],
  ['continueForEach', 'continue-outside-loop'],
]);

/**
 * Check with the rules of Eligius that the raw `when` / `otherwise` / `endWhen` and `forEach` /
 * `endForEach` calls of an operation list are closed and nest, and those of every list in it. Each
 * `if`, `for` and `with` closes itself, so every list must balance on its own. A problem is
 * reported on its call. `inLoop`: the list stands in a loop, so `breakForEach` may be in it.
 */
export function reportControlFlowPairing(
  operations: readonly OperationStatement[] | undefined,
  accept: ValidationAcceptor,
  inLoop = false
): void {
  const statements = operations ?? [];
  const calls = statements.map(statement =>
    isOperationCall(statement) ? getOperationCallName(statement) : ''
  );
  const names = calls.map(name => (LEAVES_A_LOOP.has(name) ? '' : name));
  for (const { index, message } of findFlowControlProblems(names)) {
    accept('error', formatValidationMessage(message.replace(/\.$/, ''), HINT), {
      node: statements[index] as AstNode,
      code: diagnosticCode('control_flow'),
    });
  }
  let rawLoops = 0;
  for (const [index, statement] of statements.entries()) {
    if (calls[index] === 'forEach') rawLoops++;
    if (calls[index] === 'endForEach') rawLoops--;
    const here = inLoop || rawLoops > 0;
    const code = LEAVES_A_LOOP.get(calls[index]);
    if (code && !here) {
      accept('error', `'${calls[index]}' can only be used inside a loop`, {
        node: statement as AstNode,
        code,
      });
    }
    for (const list of operationListsOf(statement)) {
      reportControlFlowPairing(list.statements, accept, here || isForStatement(statement));
    }
  }
}
