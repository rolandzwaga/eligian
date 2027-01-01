import type { ValidationAcceptor } from 'langium';
import type { ForStatement, IfStatement } from '../generated/ast.js';
import { collectionProblem, conditionProblem } from '../typing/check-control-flow.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';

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
