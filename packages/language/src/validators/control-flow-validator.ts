import { findForbiddenProperty } from 'eligius/metadata';
import type { ValidationAcceptor } from 'langium';
import type { ForStatement, IfStatement, OperationCall } from '../generated/ast.js';
import { collectionProblem, conditionProblem } from '../typing/check-control-flow.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { writtenTexts } from '../utils/written-texts.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { forbiddenPropertyMessage } from './expression-validator.js';

/**
 * Validations for `if` and `for`. An empty `else` is not reported: the AST has `elseOps` whether
 * the author wrote an `else` or not.
 */
export class ControlFlowValidator extends BaseValidator {
  checkCondition(node: IfStatement, accept: ValidationAcceptor): void {
    const problem = node.condition && conditionProblem(node.condition);
    if (!problem) return;
    accept(problem.severity, problem.message, {
      node,
      property: 'condition',
      code: diagnosticCode('if-condition-not-boolean'),
    });
  }

  /** The text of a raw `when("…")`; an `if` always compiles to one that the engine can read. */
  checkConditionText(call: OperationCall, accept: ValidationAcceptor): void {
    for (const { expression: node, problem, chains } of writtenTexts(call)) {
      if (problem !== undefined) {
        const reason = problem.replace(/\.$/, '');
        accept(
          'error',
          getOperationCallName(call) === 'when'
            ? `This is no condition: ${reason}. Write \`if (…) { … }\` instead`
            : `This is no expression: ${reason}. Write it where its value goes instead, without quotes around it`,
          { node, code: diagnosticCode('invalid-condition') }
        );
      }
      for (const { chain } of chains) {
        const name = findForbiddenProperty(chain);
        if (name === undefined) continue;
        accept('error', forbiddenPropertyMessage(name), {
          node,
          code: diagnosticCode('forbidden-property'),
        });
      }
    }
  }

  checkThenBranch(node: IfStatement, accept: ValidationAcceptor): void {
    if (!node.condition || node.thenOps.length > 0) return; // without condition: a syntax error
    accept('warning', 'If statement has empty then branch', {
      node,
      property: 'thenOps',
      code: diagnosticCode('if-empty-then'),
    });
  }

  checkCollection(node: ForStatement, accept: ValidationAcceptor): void {
    const problem = node.collection && collectionProblem(node.collection);
    if (!problem) return;
    if (problem.severity === 'warning' && !this.services.validation.Settings.types) return;
    accept(problem.severity, problem.message, {
      node,
      property: 'collection',
      code: diagnosticCode('for-collection-not-array'),
    });
  }

  checkBody(node: ForStatement, accept: ValidationAcceptor): void {
    if (!node.collection || node.body.length > 0) return; // without collection: a syntax error
    accept('warning', 'For loop has empty body', {
      node,
      property: 'body',
      code: diagnosticCode('for-empty-body'),
    });
  }
}
