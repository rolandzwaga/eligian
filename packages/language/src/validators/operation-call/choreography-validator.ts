import type { ValidationAcceptor } from 'langium';
import {
  extensionsImportOf,
  hostChoreographies,
} from '../../compiler/operations/host-operations.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import {
  type Expression,
  isProgram,
  type LibraryImport,
  type OperationCall,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { constantString } from '../route-references.js';
import { unknownHostNameMessage } from './host-name-message.js';
import { reportLibraryHostNames } from './library-host-names.js';

/** `runChoreography(<choreography>, …)`: the choreography at argument 0, or undefined. */
export function choreographyArgument(call: OperationCall): Expression | undefined {
  return getOperationCallName(call) === 'runChoreography' ? call.args[0] : undefined;
}

/**
 * The choreography of `runChoreography` (Eligius 4.7): a literal, or a constant. What is only
 * known while playing is not checked.
 */
export class ChoreographyValidator extends BaseValidator {
  /** It names a declared choreography; a library's are checked by its programs. */
  checkChoreographyName(operation: OperationCall, accept: ValidationAcceptor): void {
    const choreography = choreographyArgument(operation);
    const name = constantString(choreography);
    if (name === undefined || !this.getProgram(operation)) return;

    const declared = hostChoreographies(operation).map(c => c.name);
    if (name !== '' && declared.includes(name)) return;
    accept(
      'error',
      unknownHostNameMessage('choreography', name, declared, extensionsImportOf(operation)?.path),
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
