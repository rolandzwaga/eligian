import type { ValidationAcceptor } from 'langium';
import type { VariableDeclaration } from '../generated/ast.js';
import { findConstCycle, formatConstCycle } from '../utils/const-cycles.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { RESERVED_KEYWORDS } from './validation-constants.js';

/** Validations for `const` declarations, in a program and in a block. */
export class ConstantValidator extends BaseValidator {
  /** Most reserved keywords are a syntax error before this; the rest is caught here. */
  checkReservedName(constant: VariableDeclaration, accept: ValidationAcceptor): void {
    if (!RESERVED_KEYWORDS.has(constant.name)) return;
    accept(
      'error',
      `'${constant.name}' is a reserved keyword and cannot be used as a constant name`,
      { node: constant, property: 'name', code: diagnosticCode('constant-reserved-name') }
    );
  }

  /** `const a = @b` with `const b = @a`: reported on every constant of the cycle. */
  checkCycle(constant: VariableDeclaration, accept: ValidationAcceptor): void {
    const cycle = findConstCycle(constant);
    if (!cycle) return;
    accept('error', `Constant '${constant.name}' refers to itself (${formatConstCycle(cycle)})`, {
      node: constant,
      property: 'value',
      code: diagnosticCode('constant-cycle'),
    });
  }
}
