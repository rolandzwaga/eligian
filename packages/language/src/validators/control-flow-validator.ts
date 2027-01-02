import { findForbiddenProperty } from 'eligius/metadata';
import type { ValidationAcceptor } from 'langium';
import {
  type BinaryExpression,
  type BreakStatement,
  type ContinueStatement,
  type ForStatement,
  type IfStatement,
  isOperationStatement,
  type OperationCall,
  type StaggerBlock,
} from '../generated/ast.js';
import {
  comparisonProblem,
  fixedCondition,
  isEmptyList,
  neverCompared,
} from '../typing/check-conditions.js';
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

  /** `n > 5 && n < 3`, and what an `if` around it already says */
  checkFixedCondition(node: IfStatement, accept: ValidationAcceptor): void {
    const message = this.services.validation.Settings.types && fixedCondition(node);
    if (!message) return;
    accept('warning', message, {
      node,
      property: 'condition',
      code: diagnosticCode('condition-always-same'),
    });
  }

  /** `age == 5` where `age` is a text */
  checkComparison(node: BinaryExpression, accept: ValidationAcceptor): void {
    const problem = this.services.validation.Settings.types && comparisonProblem(node);
    if (!problem) return;
    const code = diagnosticCode('comparison-never-equal');
    accept('warning', problem.message, {
      node: problem.node ?? node,
      code,
      data: { code, suggestions: problem.suggestions ?? [] },
    });
  }

  /** `act("bgi")` where `act` only knows `"big"` */
  checkComparedArguments(call: OperationCall, accept: ValidationAcceptor): void {
    if (!this.services.validation.Settings.types) return;
    const code = diagnosticCode('comparison-never-equal');
    for (const { index, message, suggestions } of neverCompared(call)) {
      accept('warning', message, {
        node: call,
        property: 'args',
        index,
        code,
        data: { code, suggestions },
      });
    }
  }

  /** What stands after a `break` or `continue` in the same list */
  checkAfterJump(node: BreakStatement | ContinueStatement, accept: ValidationAcceptor): void {
    const list: unknown = Reflect.get(node.$container, node.$containerProperty ?? '');
    const next: unknown = Array.isArray(list) ? list[(node.$containerIndex ?? 0) + 1] : undefined;
    if (!this.services.validation.Settings.types || !isOperationStatement(next)) return;
    const word = node.$type === 'BreakStatement' ? 'break' : 'continue';
    accept('warning', `This never runs: it comes after a '${word}'`, {
      node: next,
      code: diagnosticCode('unreachable-operation'),
    });
  }

  checkEmptyList(node: ForStatement | StaggerBlock, accept: ValidationAcceptor): void {
    if (!this.services.validation.Settings.types || !isEmptyList(node)) return;
    accept('warning', 'This list is empty, so nothing happens for it', {
      node: node.$type === 'ForStatement' ? node.collection : node.items,
      code: diagnosticCode('empty-list'),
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
