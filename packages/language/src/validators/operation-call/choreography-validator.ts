import type { ValidationAcceptor } from 'langium';
import {
  extensionsImportOf,
  hostChoreographies,
} from '../../compiler/operations/host-operations.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import {
  type Expression,
  isProgram,
  isStringLiteral,
  type LibraryImport,
  type OperationCall,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { unknownHostNameMessage } from './host-name-message.js';
import { reportLibraryHostNames } from './library-host-names.js';

/** `runChoreography(<choreography>, …)`: the choreography at argument 0, or undefined. */
export function choreographyArgument(call: OperationCall): Expression | undefined {
  return getOperationCallName(call) === 'runChoreography' ? call.args[0] : undefined;
}

/**
 * The choreography of `runChoreography` (Eligius 4.7). Only a string literal is
 * checked here; a constant is folded by the compiler, and Eligius' lint checks
 * the compiled name (`E321`).
 */
export class ChoreographyValidator extends BaseValidator {
  /** A literal names a declared choreography; a library's are checked by its programs. */
  checkChoreographyName(operation: OperationCall, accept: ValidationAcceptor): void {
    const choreography = choreographyArgument(operation);
    if (!isStringLiteral(choreography) || !this.getProgram(operation)) return;

    const declared = hostChoreographies(operation).map(c => c.name);
    if (choreography.value !== '' && declared.includes(choreography.value)) return;
    accept(
      'error',
      unknownHostNameMessage(
        'choreography',
        choreography.value,
        declared,
        extensionsImportOf(operation)?.path
      ),
      {
        node: operation,
        property: 'args',
        index: 0,
        data: { code: diagnosticCode('unknown-choreography') },
      }
    );
  }

  /** The literals of the library actions a program reaches, on its import entries. */
  checkLibraryChoreographies(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (!isProgram(program)) return;
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    reportLibraryHostNames(
      node,
      'choreography',
      scope.getLibraryChoreographyUses(program),
      hostChoreographies(program).map(c => c.name),
      extensionsImportOf(program)?.path,
      accept
    );
  }
}
