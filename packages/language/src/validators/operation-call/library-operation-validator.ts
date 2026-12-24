import type { ValidationAcceptor } from 'langium';
import {
  extensionsImportOf,
  findHostOperation,
  hostOperations,
  hostSignature,
} from '../../compiler/operations/host-operations.js';
import { getAllOperationNames, hasOperation } from '../../compiler/operations/index.js';
import {
  validateParameterCount,
  validateParameterTypes,
} from '../../compiler/operations/validator.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import { isInteractionStatement, isProgram, type LibraryImport } from '../../generated/ast.js';
import { formatValidationMessage } from '../../utils/error-builder.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { unknownHostNameMessage } from './host-name-message.js';

/**
 * The host operations of library actions. A library declares none, so a call
 * of a name that is neither an action nor an Eligius operation is checked by
 * the programs that reach it, against their declaration: that there is one, and
 * that the arguments fit. Reported on the import entry.
 */
export class LibraryOperationValidator extends BaseValidator {
  checkLibraryOperations(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (!isProgram(program)) return;
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const reported = new Set<string>();

    for (const { libraryImport, entry, action, libraryPath, call, callee } of scope.getLibraryCalls(
      program
    )) {
      const name = getOperationCallName(call);
      if (libraryImport !== node || callee || !name || name === 'addController') continue;
      // `on click "#a" run x()` starts an action: the library itself reports an unknown one
      if (hasOperation(name) || isInteractionStatement(call.$container)) continue;

      const where = ` in action '${action.name}' (${libraryPath})`;
      const report = (message: string, code: string) => {
        const key = `${node.actions.indexOf(entry)}:${message}`;
        if (reported.has(key)) return;
        reported.add(key);
        accept('error', message, { node: entry, data: { code } });
      };

      const declaration = findHostOperation(name, program);
      if (!declaration) {
        report(
          unknownHostNameMessage(
            'operation',
            name,
            hostOperations(program).map(operation => operation.name),
            extensionsImportOf(program)?.path,
            where,
            getAllOperationNames()
          ),
          diagnosticCode('unknown_operation')
        );
        continue;
      }
      const signature = hostSignature(declaration);
      const count = validateParameterCount(signature, call.args.length);
      for (const error of count ? [count] : validateParameterTypes(signature, call.args)) {
        report(
          `${name}(…)${where}: ${formatValidationMessage(error.message, error.hint)}`,
          error.code.toLowerCase()
        );
      }
    }
  }
}
