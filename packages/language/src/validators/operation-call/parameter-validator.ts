import type { AstNode, ValidationAcceptor } from 'langium';
import {
  getOperationSignature,
  hasOperation,
  validateParameterCount,
  validateParameterTypes,
} from '../../compiler/index.js';
import { controllerSignature } from '../../compiler/operations/host-operations.js';
import type { ParameterTypeError } from '../../compiler/operations/validator.js';
import { isStaggerBlock, isStringLiteral, type OperationCall } from '../../generated/ast.js';
import { formatValidationMessage } from '../../utils/error-builder.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { findCallableActionByName } from './action-resolution.js';

/** Controller parameters with a literal check (and a code) of their own. */
const SEPARATELY_CHECKED: Readonly<Record<string, string>> = {
  CanvasController: 'renderer', // renderer-not-literal
  PinnedLabelController: 'anchor', // invalid-pinned-label-anchor
};

/**
 * Validates operation/action call argument counts, parameter types, and
 * (informational) operation dependencies.
 *
 * Split out of the former monolithic `OperationCallValidator` (W1) as the
 * "parameter count / type" check family.
 */
export class ParameterValidator extends BaseValidator {
  /**
   * Report an `invalid_parameter_count` error when an action call's argument
   * count does not match its declared parameter count.
   *
   * Single source of truth (D28) for the identical expected-vs-actual check that
   * was hand-coded for local, imported, and library action calls.
   *
   * @param opName - The action name as written at the call site
   * @param parameters - The action's declared parameters (undefined → 0 expected)
   * @param argumentCount - Number of arguments supplied at the call site
   * @param node - The call node to attach the diagnostic to
   * @param accept - Langium validation acceptor
   */
  private reportActionParameterCountError(
    opName: string,
    parameters: ReadonlyArray<{ name: string }> | undefined,
    argumentCount: number,
    node: AstNode,
    accept: ValidationAcceptor,
    implicitArgs = 0
  ): void {
    // `implicitArgs` are parameters the call site doesn't supply explicitly — a
    // `stagger`'s action-call form fills the action's first parameter with the
    // current item, so callers write `with revealCard()` for a 1-param action.
    const declared = parameters?.length ?? 0;
    const expectedCount = Math.max(0, declared - implicitArgs);
    if (argumentCount !== expectedCount) {
      const explicitNames =
        parameters
          ?.slice(implicitArgs)
          .map(p => p.name)
          .join(', ') ?? '';
      accept(
        'error',
        `Action '${opName}' expects ${expectedCount} argument(s) but got ${argumentCount}. Expected: ${explicitNames}`,
        {
          node,
          property: 'args',
          code: diagnosticCode('invalid_parameter_count'),
        }
      );
    }
  }

  /**
   * Validate that the correct number of parameters are provided.
   * Checks against required and optional parameters from the registry.
   */
  checkParameterCount(operation: OperationCall, accept: ValidationAcceptor): void {
    const opName = getOperationCallName(operation);
    const argumentCount = operation.args.length;

    // Feature 035: Skip parameter count validation for addController
    // (handled by checkControllerCall instead)
    if (opName === 'addController') {
      return;
    }

    // A `stagger … with action()` call has its first parameter auto-filled with
    // the current item, so one fewer explicit argument is expected.
    const implicitArgs =
      isStaggerBlock(operation.$container) && operation.$containerProperty === 'actionCall' ? 1 : 0;

    // Check if this is an action call (local, library, or imported by name or
    // alias), in Program and Library files alike
    const action = findCallableActionByName(this.services, opName, operation);
    if (action) {
      this.reportActionParameterCountError(
        opName,
        action.parameters,
        argumentCount,
        operation,
        accept,
        implicitArgs
      );
      return;
    }

    // Only validate built-in operations if not an action
    if (!hasOperation(opName, operation)) {
      return;
    }

    const signature = getOperationSignature(opName, operation)!;

    // Use compiler validation logic
    const error = validateParameterCount(signature, argumentCount);

    if (error) {
      const message = formatValidationMessage(error.message, error.hint);

      accept('error', message, {
        node: operation,
        property: 'args',
        code: error.code.toLowerCase(),
      });
    }
  }

  /**
   * Validate parameter types match expected types from operation signature.
   * Performs compile-time type checking where possible.
   *
   * Property chains and expressions are validated at runtime, not compile-time.
   */
  checkParameterTypes(operation: OperationCall, accept: ValidationAcceptor): void {
    const opName = getOperationCallName(operation);

    if (opName === 'addController') {
      this.checkControllerArgumentTypes(operation, accept);
      return;
    }

    // Only validate if operation exists (avoid duplicate errors)
    if (!hasOperation(opName, operation)) {
      return;
    }

    const signature = getOperationSignature(opName, operation)!;

    // Use compiler validation logic
    for (const error of validateParameterTypes(signature, operation.args)) {
      this.reportParameterTypeError(error, error.parameterIndex, operation, accept);
    }
  }

  /**
   * The arguments after the controller name, against the controller's parameters
   * (spec 061 FR-041). An unknown controller and a wrong number of arguments are
   * left to `checkControllerCall`.
   */
  private checkControllerArgumentTypes(operation: OperationCall, accept: ValidationAcceptor): void {
    const controller = operation.args[0];
    if (!isStringLiteral(controller)) return;
    const signature = controllerSignature(controller.value, operation);
    if (!signature) return;

    for (const error of validateParameterTypes(signature, operation.args.slice(1))) {
      if (error.parameterName === SEPARATELY_CHECKED[signature.systemName]) continue;
      // Argument 0 is the controller name
      this.reportParameterTypeError(error, error.parameterIndex + 1, operation, accept);
    }
  }

  private reportParameterTypeError(
    error: ParameterTypeError,
    index: number,
    operation: OperationCall,
    accept: ValidationAcceptor
  ): void {
    accept('error', formatValidationMessage(error.message, error.hint), {
      node: operation,
      property: 'args',
      index,
      code: error.code.toLowerCase(),
    });
  }
}
