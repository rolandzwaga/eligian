import { findDataTargetProblem, isPropertyChain } from 'eligius/metadata';
import type { AstNode, DiagnosticInfo, ValidationAcceptor } from 'langium';
import {
  isActionDefinition,
  isObjectLiteral,
  isVariableReference,
  type OperationCall,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';

/** Diagnostic code for a setData key whose target Eligius does not recognise. */
export const INVALID_SET_DATA_TARGET_CODE = diagnosticCode('invalid_setdata_target');

/** Data on an {@link INVALID_SET_DATA_TARGET_CODE} diagnostic that the quick fix can apply. */
export interface InvalidSetDataTargetData {
  readonly code: typeof INVALID_SET_DATA_TARGET_CODE;
  /** The key with the missing `$` added, when that is the only problem. */
  readonly fixedKey?: string;
}

/**
 * Validates the keys of `setData({ "$operationdata.name": value, ... })`.
 *
 * Eligius reads each key's target as its first segment minus the first
 * character, so `"operationdata.name"` becomes target `perationdata` and throws
 * "Unrecognized target" at runtime. A key must be `$operationdata.<path>`,
 * `$globaldata.<path>` or `$scope.<path>` (the target is case-insensitive). The run context
 * (`$scope.action`, …) is read-only, and what the engine runs a list with (`$scope.loopIndex`, …)
 * should not be written: the rules of Eligius itself.
 */
export class SetDataValidator extends BaseValidator {
  checkSetDataTargets(call: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(call) !== 'setData' || isActionDefinition(call.operationName?.ref)) {
      return;
    }
    const [written] = call.args;
    const properties = isVariableReference(written) ? written.variable?.ref?.value : written;
    if (!isObjectLiteral(properties)) return;

    for (const property of properties.properties) {
      const key = String(property.key);
      const isWritten = properties === written;
      const place: DiagnosticInfo<AstNode> = isWritten
        ? { node: property, property: 'key' as never }
        : { node: call, property: 'args' as never, index: 0 };
      if (isPropertyChain(key)) {
        const problem = findDataTargetProblem(key);
        if (!problem) continue;
        if (problem.severity === 'warning' && !this.services.validation.Settings.types) continue;
        const data: InvalidSetDataTargetData = { code: INVALID_SET_DATA_TARGET_CODE };
        accept(problem.severity, `setData: ${problem.message}`, {
          ...place,
          data,
        } as DiagnosticInfo<AstNode>);
        continue;
      }

      const missingDollar = isPropertyChain(`$${key}`);
      const data: InvalidSetDataTargetData =
        missingDollar && isWritten
          ? { code: INVALID_SET_DATA_TARGET_CODE, fixedKey: `$${key}` }
          : { code: INVALID_SET_DATA_TARGET_CODE };
      const message = missingDollar
        ? `setData target '${key}' needs a '$' prefix: '$${key}'. Eligius rejects '${key}' at runtime`
        : `setData target '${key}' is not recognised. Use '$operationdata.<name>', '$globaldata.<name>' or '$scope.<name>'`;

      accept('error', message, { ...place, data } as DiagnosticInfo<AstNode>);
    }
  }
}
