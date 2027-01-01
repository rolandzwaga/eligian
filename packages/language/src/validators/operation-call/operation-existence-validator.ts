import { AstUtils, type ValidationAcceptor } from 'langium';
import { hostOperations } from '../../compiler/operations/host-operations.js';
import { getAllOperationNames, hasOperation } from '../../compiler/operations/index.js';
import { validateOperationExists } from '../../compiler/operations/validator.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import {
  isEndableActionDefinition,
  isForStatement,
  isIfStatement,
  isInteractionStatement,
  isLibrary,
  isSequenceItem,
  isStaggerBlock,
  type OperationCall,
  type TimedEvent,
} from '../../generated/ast.js';
import { formatValidationMessage } from '../../utils/error-builder.js';
import { eventLoopEnds } from '../../utils/event-loop-ends.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { findCallableActionByName, suggestCallNames } from './action-resolution.js';

/**
 * Validates that an operation call resolves to a known operation or action, and
 * enforces the unified-syntax rule that only actions (never bare operations) may
 * be used directly in timeline events.
 *
 * Split out of the former monolithic `OperationCallValidator` (W1) as the
 * "operation existence / resolution" check family.
 */
export class OperationExistenceValidator extends BaseValidator {
  /**
   * Validate that an operation exists in the Eligius registry.
   * Provides typo suggestions: the callable actions and the operations with a
   * similar name.
   *
   * A direct timeline call is left to {@link checkTimelineOperationCall}: only
   * an action can be called there, so one typo gets one diagnostic.
   *
   * This gives instant IDE feedback with red squiggles and helpful suggestions.
   */
  checkOperationExists(operation: OperationCall, accept: ValidationAcceptor): void {
    if (this.isDirectTimelineCall(operation)) {
      return;
    }

    const opName = getOperationCallName(operation);
    if (!opName) return; // a syntax error

    // T020: Skip operation validation if this is an action call: a local
    // action, a library action (private helpers included, Feature 023 FR-010)
    // or an imported action by name or alias (Feature 024/032), in Program
    // and Library files alike.
    if (findCallableActionByName(this.services, opName, operation)) {
      return;
    }

    // Use compiler validation logic
    const error = validateOperationExists(opName, operation, name =>
      suggestCallNames(this.services, name, operation, [
        ...getAllOperationNames(),
        ...hostOperations(operation).map(host => host.name),
      ])
    );

    if (error) {
      // A library declares no host operations: its programs check the name
      // (checkLibraryOperations). Only one that looks like a slip is mentioned.
      const scope = this.services.references.ScopeProvider as EligianScopeProvider;
      const maybeHostOperation =
        isLibrary(AstUtils.findRootNode(operation)) &&
        !isInteractionStatement(operation.$container) &&
        !scope.isActionOfImportedLibrary(opName, operation);
      if (maybeHostOperation && error.suggestions.length === 0) return;
      const message = formatValidationMessage(error.message, error.hint);

      accept(maybeHostOperation ? 'warning' : 'error', message, {
        node: operation,
        property: 'operationName',
        code: error.code.toLowerCase(),
        data: { suggestions: error.suggestions },
      });
    }
  }

  /**
   * T020-T023: Validate OperationCall when used in timeline context
   *
   * With unified syntax, OperationCall can appear as TimelineAction.
   * We need to validate that it resolves to a defined action (not an operation).
   */
  checkTimelineOperationCall(call: OperationCall, accept: ValidationAcceptor): void {
    // Check if this OperationCall is in a direct timeline event (not in InlineEndableAction)
    const isDirectTimelineCall = this.isDirectTimelineCall(call);

    if (!isDirectTimelineCall) {
      // Not a direct timeline call - normal validation applies
      // (could be in action body, InlineEndableAction, control flow, etc.)
      return;
    }

    // Direct timeline call - must be an action call, NOT an operation
    const callName = getOperationCallName(call);
    if (!callName) return; // a syntax error

    // Timeline events only exist in programs
    if (!this.getProgram(call)) {
      return; // Can't validate without program context
    }

    // Valid local or imported (by name or alias) action call
    if (findCallableActionByName(this.services, callName, call)) {
      return;
    }

    // Check if it's an operation (ERROR - operations not allowed as direct timeline actions)
    if (hasOperation(callName, call)) {
      accept(
        'error',
        `Operation '${callName}' cannot be used directly in timeline events. Define an action that calls this operation, then call the action.`,
        {
          node: call,
          property: 'operationName',
          code: diagnosticCode('operation-in-timeline-event'),
        }
      );
      return;
    }

    // Unknown - neither action nor operation
    const suggestions = suggestCallNames(this.services, callName, call);
    const hint =
      suggestions.length > 0
        ? `Did you mean: ${suggestions.join(', ')}?`
        : 'Define this action before using it in timeline events.';
    accept('error', `Unknown action: ${callName}. ${hint}`, {
      node: call,
      property: 'operationName',
      code: diagnosticCode('unknown-action-in-timeline-event'),
      data: { suggestions },
    });
  }

  /**
   * `at 0s..2s if (…) { hi("#a") }` starts the endable action `hi` and does not end it, for the
   * condition can have changed by then; in a loop that `break` or `continue` cuts short, some items
   * may not have started.
   */
  checkEndableCallsEnd(event: TimedEvent, accept: ValidationAcceptor): void {
    const action = event.action;
    if (!isForStatement(action) && !isIfStatement(action)) return;
    const isEndable = (call: OperationCall) =>
      isEndableActionDefinition(
        findCallableActionByName(this.services, getOperationCallName(call), call)
      );
    for (const call of eventLoopEnds(action, isEndable).notEnded) {
      const name = getOperationCallName(call);
      accept(
        'warning',
        `'${name}' starts here but does not end with the event: at that time it is not known whether it ran. Write the event with two blocks, at … [ … ] [ … ], and call '${name}' in both: the call in the second block ends it.`,
        { node: call, property: 'operationName', code: diagnosticCode('endable-action-not-ended') }
      );
    }
  }

  /**
   * T053-T054: US3 - Check if OperationCall is a direct timeline call
   * Handles direct calls and calls within ForStatement/IfStatement in timelines
   *
   * Returns true only for direct timeline calls like:
   *   at 0s..5s actionCall()
   *   at 0s..5s for (...) { actionCall() }
   *   sequence { actionCall() for 2s }
   *   stagger 200ms [...] with actionCall() for 2s
   *
   * Returns false for:
   *   - Calls inside action definition bodies
   *   - Calls inside InlineEndableAction blocks (operations allowed there)
   */
  private isDirectTimelineCall(call: OperationCall): boolean {
    let current: any = call.$container;

    // Walk up to find if we're in a direct timeline context
    while (current) {
      // If we hit an action definition body, we're NOT a direct timeline call
      if (
        current.$type === 'RegularActionDefinition' ||
        current.$type === 'EndableActionDefinition'
      ) {
        return false;
      }

      // If we're inside an InlineEndableAction, we're NOT a direct timeline call
      // (operations are allowed inside inline endable action blocks)
      // Likewise inside `on enter` / `on leave` blocks (audit idea #6)
      if (current.$type === 'InlineEndableAction' || current.$type === 'TimelineLifecycle') {
        return false;
      }

      // `sequence { show("#a") for 2s }` and `stagger … with show()` start an action by its name
      if (isSequenceItem(current) || isStaggerBlock(current)) return current.actionCall === call;

      if (current.$type === 'TimedEvent') {
        const timedEvent = current as TimedEvent;

        // Direct action: OperationCall is the timeline action itself
        if (timedEvent.action === call) {
          return true;
        }

        // T053: Control flow in timeline: Check if call is inside ForStatement/IfStatement
        // that is the timeline action
        if (
          timedEvent.action &&
          (timedEvent.action.$type === 'ForStatement' || timedEvent.action.$type === 'IfStatement')
        ) {
          // The call is somewhere inside control flow - check if it's in this timeline event
          return this.isDescendantOf(call, timedEvent.action);
        }
      }
      current = current.$container;
    }

    return false;
  }

  /**
   * T053: Helper - Check if node is a descendant of ancestor
   */
  private isDescendantOf(node: any, ancestor: any): boolean {
    let current = node.$container;
    while (current) {
      if (current === ancestor) {
        return true;
      }
      current = current.$container;
    }
    return false;
  }
}
