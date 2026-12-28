import { type AstNode, AstUtils, type ValidationAcceptor } from 'langium';
import { hasOperation } from '../../compiler/operations/index.js';
import { findSimilar } from '../../compiler/utils/string-similarity.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import {
  EndableActionDefinition,
  type Expression,
  InlineEndableAction,
  isArrayLiteral,
  isBinaryExpression,
  isBooleanLiteral,
  isNullLiteral,
  isNumberLiteral,
  isObjectLiteral,
  isParameterReference,
  isPropertyChainReference,
  isStringLiteral,
  isSystemPropertyReference,
  isTimedEvent,
  isTimelineLifecycle,
  isTimeValue,
  isUnaryExpression,
  isVariableReference,
  type OperationCall,
  RegularActionDefinition,
  SequenceBlock,
  SequenceItem,
  StaggerBlock,
  TimedEvent,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { operationListOwner } from '../../utils/operation-list-owner.js';
import { isOpenEvent } from '../../utils/time-constants.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';

/** The operations whose first argument names a parameter target. */
const PARAMETER_OPERATIONS: ReadonlySet<string> = new Set(['setParameter', 'animateParameter']);

/**
 * Where an `animateParameter` call sits (FR-010–FR-012):
 * - `start`: a start list of a timeline action (accepted);
 * - `open-range`: `on enter`, or the start of an open range (`at 5s.. [ … ]`,
 *   open stagger items) (warning);
 * - `in-end`: `on leave` or an end list of a timeline action (warning);
 * - `action-body`: an action definition's body (error);
 * - `other`: anything else (error; default-deny).
 */
export type AnimateParameterPlacement = 'start' | 'open-range' | 'in-end' | 'action-body' | 'other';

/**
 * The accepted owners, as `<owner $type>.<container property>`. Anything not
 * listed is `'other'`: the check is default-deny, so a list owner the grammar
 * gains later is an error until a requirement adds a row. `TimelineLifecycle`
 * depends on its `kind` and is handled apart.
 */
const PLACEMENT_BY_OWNER: ReadonlyMap<string, AnimateParameterPlacement> = new Map<
  string,
  AnimateParameterPlacement
>([
  [`${TimedEvent.$type}.${TimedEvent.action}`, 'start'],
  [`${InlineEndableAction.$type}.${InlineEndableAction.startOperations}`, 'start'],
  [`${InlineEndableAction.$type}.${InlineEndableAction.endOperations}`, 'in-end'],
  [`${SequenceItem.$type}.${SequenceItem.startOps}`, 'start'],
  [`${SequenceItem.$type}.${SequenceItem.endOps}`, 'in-end'],
  [`${SequenceBlock.$type}.${SequenceBlock.prelude}`, 'start'],
  [`${SequenceBlock.$type}.${SequenceBlock.postlude}`, 'in-end'],
  [`${StaggerBlock.$type}.${StaggerBlock.startOps}`, 'start'],
  [`${StaggerBlock.$type}.${StaggerBlock.endOps}`, 'in-end'],
  [`${RegularActionDefinition.$type}.${RegularActionDefinition.operations}`, 'action-body'],
  [`${EndableActionDefinition.$type}.${EndableActionDefinition.startOperations}`, 'action-body'],
  [`${EndableActionDefinition.$type}.${EndableActionDefinition.endOperations}`, 'action-body'],
]);

/**
 * Classifies where `call` sits by its nearest enclosing operation list, looking
 * through `for`, `if` / `else` and `with` statements (FR-010–FR-012).
 */
export function animateParameterPlacement(call: AstNode): AnimateParameterPlacement {
  const at = operationListOwner(call);
  if (!at) return 'other';
  if (isTimelineLifecycle(at.owner) && at.property === 'operations') {
    if (at.owner.kind === 'enter') return 'open-range';
    if (at.owner.kind === 'leave') return 'in-end';
    return 'other';
  }
  const placement = PLACEMENT_BY_OWNER.get(`${at.owner.$type}.${at.property}`) ?? 'other';
  // The start of an open range runs from its start to the timeline's end, like `on enter`
  const event = isTimedEvent(at.owner) ? at.owner : at.owner.$container;
  if (placement === 'start' && (isOpenEvent(at.owner) || isOpenEvent(event))) {
    return 'open-range';
  }
  return placement;
}

/** A number literal, optionally negated (`-1.5`). */
function isNumberValue(value: Expression | undefined): boolean {
  return (
    isNumberLiteral(value) ||
    (isUnaryExpression(value) && value.op === '-' && isNumberLiteral(value.operand))
  );
}

/** The kind of value a constant holds, for the anchor message (FR-007). */
function constantKind(value: Expression | undefined): string {
  if (isStringLiteral(value)) return 'string';
  if (isBooleanLiteral(value)) return 'boolean';
  if (isArrayLiteral(value)) return 'array';
  if (isObjectLiteral(value)) return 'object';
  if (isTimeValue(value)) return 'time';
  if (isNullLiteral(value)) return 'null';
  return 'expression';
}

/** `a string`, `an array`, `an expression`, `null`. */
function articled(kind: string): string {
  if (kind === 'null') return 'null';
  return /^[aeiou]/.test(kind) ? `an ${kind}` : `a ${kind}`;
}

/** A whole anchor argument that is a reference or an expression is not checked (FR-007). */
function isUncheckedAnchor(anchor: Expression): boolean {
  return (
    isParameterReference(anchor) ||
    isVariableReference(anchor) ||
    isSystemPropertyReference(anchor) ||
    isPropertyChainReference(anchor) ||
    isBinaryExpression(anchor) ||
    isUnaryExpression(anchor)
  );
}

const ANCHOR_MESSAGE =
  'The anchor of PinnedLabelController must be a non-empty array of numbers (a point, e.g. [0, 0, 1]) or a non-empty string (a named anchor, e.g. "ISS").';

const PLACEMENT_FIRST =
  'animateParameter only works in the start operations of a timeline action; here it throws at runtime.';
const PLACEMENT_FIX =
  'Put animateParameter directly in the start block of an at event: at 2s..6s [ animateParameter(…) ]';

/**
 * Checks of the frame-parameter operations and controllers that Eligius 4.4.0
 * added (spec 060 phase 1).
 */
export class FrameParameterValidator extends BaseValidator {
  /**
   * The `anchor` of `addController("PinnedLabelController", target, anchor, …)`
   * (argument 2) is a non-empty array of numbers or a non-empty string (FR-007).
   * An element that references a constant is resolved: a constant holding anything
   * but a number is one error at that element. An action parameter, `@@x` or an
   * unresolved constant is accepted unchecked; so is a whole argument that is a
   * reference or an expression. A missing anchor is left to `checkControllerCall`
   * (FR-008).
   */
  checkPinnedLabelAnchor(operation: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(operation) !== 'addController') return;
    const controller = operation.args[0];
    if (!isStringLiteral(controller) || controller.value !== 'PinnedLabelController') return;
    const anchor = operation.args[2];
    if (!anchor || isUncheckedAnchor(anchor)) return;

    if (isStringLiteral(anchor) && anchor.value.length > 0) return;
    if (isArrayLiteral(anchor) && anchor.elements.length > 0) {
      const elementsAccepted = anchor.elements.every(
        element =>
          isNumberValue(element) ||
          isParameterReference(element) ||
          isSystemPropertyReference(element) ||
          isVariableReference(element)
      );
      if (elementsAccepted) {
        for (const element of anchor.elements) {
          if (!isVariableReference(element)) continue;
          const constant = element.variable.ref;
          if (!constant || isNumberValue(constant.value)) continue;
          accept(
            'error',
            `The constant '${constant.name}' holds ${articled(constantKind(constant.value))}, not a number: every element of a point anchor must be a number.`,
            { node: element, data: { code: diagnosticCode('invalid-pinned-label-anchor') } }
          );
        }
        return;
      }
    }

    accept('error', ANCHOR_MESSAGE, {
      node: operation,
      property: 'args',
      index: 2,
      data: { code: diagnosticCode('invalid-pinned-label-anchor') },
    });
  }

  /**
   * `animateParameter` outside a timeline action's start operations: an error in
   * an action body or any other owner (FR-010), a warning in `on enter`, `on leave`
   * and the end lists of timeline actions (FR-012), nothing in a start list
   * (FR-011). One diagnostic per call, at the call.
   */
  checkAnimateParameterPlacement(operation: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(operation) !== 'animateParameter') return;
    if (!hasOperation('animateParameter', operation)) return;
    const at = { node: operation, property: 'operationName' } as const;

    switch (animateParameterPlacement(operation)) {
      case 'start':
        return;
      case 'action-body':
        accept(
          'error',
          `${PLACEMENT_FIRST} Calling this action from a timed event does not help: a call starts the action as an action of its own (requestAction + startAction). ${PLACEMENT_FIX}`,
          { ...at, data: { code: diagnosticCode('animate-parameter-placement') } }
        );
        return;
      case 'other':
        accept('error', `${PLACEMENT_FIRST} ${PLACEMENT_FIX}`, {
          ...at,
          data: { code: diagnosticCode('animate-parameter-placement') },
        });
        return;
      case 'open-range':
        accept(
          'warning',
          AstUtils.getContainerOfType(operation, isTimelineLifecycle)
            ? "animateParameter in 'on enter' ramps over the whole timeline (its action runs from 0 to the timeline's end); on a timeline without a finite duration the value stays at 'from'. For a ramp over a range, put it in the start block of an at event."
            : "animateParameter in an open range ('at 5s..') ramps from its start to the timeline's end (the range has no end); on a timeline without a finite duration the value stays at 'from'. For a ramp over a range, give the event an end ('at 5s..8s').",
          { ...at, data: { code: diagnosticCode('animate-parameter-open-range') } }
        );
        return;
      case 'in-end':
        accept(
          'warning',
          "animateParameter in an end block or 'on leave' acts at most once, like setParameter: its binding is released at the next frame. Use setParameter to set the final value.",
          { ...at, data: { code: diagnosticCode('animate-parameter-in-end') } }
        );
        return;
    }
  }

  /**
   * A string-literal first argument of `setParameter` / `animateParameter` that no
   * `CanvasController`, `LottieController` or `CssParameterController` of the program (or a
   * library it imports) declares is a warning (FR-015). Nothing is reported for an open target set, a
   * non-literal argument or a library document (FR-016, FR-029).
   */
  checkParameterTarget(operation: OperationCall, accept: ValidationAcceptor): void {
    const name = getOperationCallName(operation);
    if (!PARAMETER_OPERATIONS.has(name) || !hasOperation(name, operation)) return;
    const target = operation.args[0];
    if (!isStringLiteral(target)) return;
    if (!this.getProgram(operation)) return; // a library: its consumers declare the targets

    const scopeProvider = this.services.references.ScopeProvider as EligianScopeProvider;
    const targets = scopeProvider.getDeclaredParameterTargets(operation);
    if (targets.open || targets.names.includes(target.value)) return;

    const declared =
      targets.names.length > 0
        ? `(declared: ${targets.names.map(n => `'${n}'`).join(', ')})`
        : '(none is declared)';
    const suggestions = findSimilar(target.value, targets.names);
    const didYouMean = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
    accept(
      'warning',
      `Parameter target '${target.value}' is not declared by a CanvasController, LottieController or CssParameterController in this program ${declared}.${didYouMean} A host may register the target itself (a host controller's addParameterTarget, or the host's code), so this is a warning.`,
      {
        node: operation,
        property: 'args',
        index: 0,
        data: { code: diagnosticCode('unknown-parameter-target') },
      }
    );
  }

  /**
   * A string-literal `target` (call argument 1) of
   * `addController("PinnedLabelController", …)` that no `CanvasController` of the program
   * (or a library it imports) declares is a warning (phase 3 FR-029, A-3); LottieController
   * targets do not count. Nothing is reported for an open set, a non-literal target or a
   * library document.
   */
  checkProjectionTarget(operation: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(operation) !== 'addController') return;
    const controller = operation.args[0];
    if (!isStringLiteral(controller) || controller.value !== 'PinnedLabelController') return;
    const target = operation.args[1];
    if (!isStringLiteral(target)) return;
    if (!this.getProgram(operation)) return; // a library: its consumers declare the targets

    const scopeProvider = this.services.references.ScopeProvider as EligianScopeProvider;
    const targets = scopeProvider.getDeclaredProjectionTargets(operation);
    if (targets.open || targets.names.includes(target.value)) return;

    const declared =
      targets.names.length > 0
        ? `(declared: ${targets.names.map(n => `'${n}'`).join(', ')})`
        : '(none is declared)';
    const suggestions = findSimilar(target.value, targets.names);
    const didYouMean = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
    accept(
      'warning',
      `Projection target '${target.value}' is not declared by a CanvasController in this program ${declared}.${didYouMean} A host may register the target itself (a host controller's addParameterTarget, or the host's code), so this is a warning.`,
      {
        node: operation,
        property: 'args',
        index: 1,
        data: { code: diagnosticCode('unknown-parameter-target') },
      }
    );
  }
}
