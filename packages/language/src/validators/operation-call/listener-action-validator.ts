import type { ValidationAcceptor } from 'langium';
import { findSimilarClasses } from '../../css/levenshtein.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import type { OperationCall } from '../../generated/ast.js';
import { findCallableAction } from '../../utils/action-scope.js';
import { actionListOf } from '../../utils/started-actions.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';

/**
 * Action names in the action list of a listener controller (spec 058, FR-055):
 * `addController("DOMEventListenerController" | "KeyboardController", …, ["a", "end:b"])`.
 * Each name, `end:` stripped, must be an action the program can call (local or imported);
 * the engine fails at runtime on an unknown one. The call is read as the dataflow reads it
 * (`utils/started-actions.ts`).
 */
export class ListenerActionValidator extends BaseValidator {
  /** addController("DOMEventListenerController" | "KeyboardController", …, [ "a", "end:b" ]) */
  checkListenerActionNames(operation: OperationCall, accept: ValidationAcceptor): void {
    const list = actionListOf(operation);
    if (!list) return;

    const scopeProvider = this.services.references.ScopeProvider as EligianScopeProvider;
    const callables = scopeProvider.getCallableActions(operation);

    for (const listed of list.actions) {
      if (!listed) continue; // not known here
      const { element, name } = listed;
      if (findCallableAction(name, callables)) continue;

      const suggestions = findSimilarClasses(name, new Set(callables.map(c => c.name)), 2, 3);
      accept(
        'error',
        `Unknown action "${name}" in the ${list.controller} action list: no action with that name is declared or imported`,
        { node: element, data: { code: diagnosticCode('unknown-listener-action'), suggestions } }
      );
    }
  }
}
