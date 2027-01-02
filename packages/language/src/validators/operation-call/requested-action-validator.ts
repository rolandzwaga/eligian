import type { ValidationAcceptor } from 'langium';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import { isEventActionDefinition, type OperationCall } from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { findSimilar } from '../../utils/similar-names.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { constantString } from '../route-references.js';

/**
 * The action of a raw `requestAction("<name>")`. Only in a program: the configuration has the names
 * that the program uses, so what a library asks for depends on who imports it. An action that only
 * a library uses has the library in its name (`lib.fade`). Eligius' lint checks both.
 */
export class RequestedActionValidator extends BaseValidator {
  checkRequestedAction(operation: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(operation) !== 'requestAction') return;
    const program = this.getProgram(operation);
    const name = constantString(operation.args[0]);
    if (!program || name === undefined || name.includes('.')) return;

    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const names = [
      ...scope.getCallableActions(operation).map(action => action.name),
      ...program.statements.filter(isEventActionDefinition).map(action => action.name),
    ];
    if (names.includes(name)) return;
    const suggestions = findSimilar(name, names);
    const hint = suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : '';
    accept('error', `There is no action '${name}' that 'requestAction' can find${hint}`, {
      node: operation,
      property: 'args',
      index: 0,
      code: diagnosticCode('unknown-requested-action'),
    });
  }
}
