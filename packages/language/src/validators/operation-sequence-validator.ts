import type { ValidationAcceptor } from 'langium';
import type { EventActionDefinition, StaggerBlock } from '../generated/ast.js';
import { BaseValidator } from './base-validator.js';
import { reportControlFlowPairing } from './control-flow-pairing.js';

/**
 * Control-flow pairing for operation lists that are not action definitions:
 * event action bodies and inline stagger blocks. Regular, endable and inline
 * endable actions get the same check from `ActionValidator`. (operationData
 * dependencies are checked for every operation list by `DataflowValidator`.)
 */
export class OperationSequenceValidator extends BaseValidator {
  /** Control-flow pairing in an event action body. */
  checkControlFlowPairingInEventAction(
    eventAction: EventActionDefinition,
    accept: ValidationAcceptor
  ): void {
    reportControlFlowPairing(eventAction.operations, accept);
  }

  /**
   * Control-flow pairing in an inline stagger block's start and end operations.
   * The `with actionCall()` form has no inline operations, so nothing is checked.
   */
  checkControlFlowPairingInStagger(stagger: StaggerBlock, accept: ValidationAcceptor): void {
    if (stagger.actionCall) {
      return;
    }
    reportControlFlowPairing(stagger.startOps, accept);
    reportControlFlowPairing(stagger.endOps, accept);
  }
}
