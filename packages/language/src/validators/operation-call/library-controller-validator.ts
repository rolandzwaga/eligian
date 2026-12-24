import type { ValidationAcceptor } from 'langium';
import { extensionsImportOf, hostControllers } from '../../compiler/operations/host-operations.js';
import { CONTROLLERS } from '../../completion/metadata/controllers.generated.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import {
  type Expression,
  isProgram,
  type LibraryImport,
  type OperationCall,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { reportLibraryHostNames } from './library-host-names.js';

/** `addController(<controller>, …)`: the controller at argument 0, or undefined. */
export function controllerNameArgument(call: OperationCall): Expression | undefined {
  return getOperationCallName(call) === 'addController' ? call.args[0] : undefined;
}

const BUILT_IN = CONTROLLERS.map(controller => controller.name);

/**
 * The controllers of library actions. A library declares no host controllers,
 * so a name that is not an Eligius controller is checked by the programs that
 * reach it, like a renderer or a choreography.
 */
export class LibraryControllerValidator extends BaseValidator {
  checkLibraryControllers(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (!isProgram(program)) return;
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    reportLibraryHostNames(
      node,
      'controller',
      scope.getLibraryControllerUses(program),
      hostControllers(program).map(c => c.name),
      extensionsImportOf(program)?.path,
      accept,
      BUILT_IN
    );
  }
}
