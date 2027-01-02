import { type AstNode, AstUtils, type DiagnosticInfo, type ValidationAcceptor } from 'langium';
import { getOperationSignature, hasOperation } from '../../compiler/operations/index.js';
import { validateParameterCount } from '../../compiler/operations/validator.js';
import {
  type ActionDefinition,
  isForStatement,
  isIfStatement,
  isObjectLiteral,
  isOperationCall,
  isSequenceItem,
  isStaggerBlock,
  isTimedEvent,
  type OperationCall,
} from '../../generated/ast.js';
import {
  type ArgumentProblem,
  actionArgumentProblems,
  callProblem,
  operationArgumentProblems,
} from '../../typing/check-arguments.js';
import { itemsOf } from '../../typing/expression-types.js';
import { calledAction, implicitArguments } from '../../typing/parameter-uses.js';
import { receiverOf } from '../../typing/signature-types.js';
import { formatValidationMessage } from '../../utils/error-builder.js';
import { mentionOf } from '../../utils/mentions.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { findSimilar } from '../../utils/similar-names.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { constantString } from '../route-references.js';
import { findCallableActionByName } from './action-resolution.js';

/** Controller parameters with a literal check (and a code) of their own. */
const SEPARATELY_CHECKED: Readonly<Record<string, string>> = {
  CanvasController: 'renderer', // renderer-not-literal
  PinnedLabelController: 'anchor', // invalid-pinned-label-anchor
};

/** The call of an `at` event, also in its `for` / `if`, or of a `sequence` item */
function isEventCall(call: AstNode): boolean {
  const container = call.$container;
  if (isForStatement(container) || isIfStatement(container)) return isEventCall(container);
  return (
    isTimedEvent(container) ||
    (isSequenceItem(container) && call.$containerProperty === 'actionCall')
  );
}

/**
 * Validates operation/action call argument counts, parameter types, and
 * (informational) operation dependencies.
 *
 * Split out of the former monolithic `OperationCallValidator` (W1) as the
 * "parameter count / type" check family.
 */
export class ParameterValidator extends BaseValidator {
  /**
   * Report an `invalid_parameter_count` error when an action call's argument
   * count does not match its declared parameter count.
   *
   * Single source of truth (D28) for the identical expected-vs-actual check that
   * was hand-coded for local, imported, and library action calls.
   *
   * @param opName - The action name as written at the call site
   * @param parameters - The action's declared parameters (undefined → 0 expected)
   * @param argumentCount - Number of arguments supplied at the call site
   * @param node - The call node to attach the diagnostic to
   * @param accept - Langium validation acceptor
   */
  private reportActionParameterCountError(
    opName: string,
    parameters: ReadonlyArray<{ name: string }> | undefined,
    argumentCount: number,
    node: AstNode,
    accept: ValidationAcceptor,
    implicitArgs = 0
  ): void {
    // `implicitArgs` are parameters the call site doesn't supply explicitly — a
    // `stagger`'s action-call form fills the action's first parameter with the
    // current item, so callers write `with revealCard()` for a 1-param action.
    const declared = parameters?.length ?? 0;
    const expectedCount = Math.max(0, declared - implicitArgs);
    if (argumentCount !== expectedCount) {
      const explicitNames =
        parameters
          ?.slice(implicitArgs)
          .map(p => p.name)
          .join(', ') ?? '';
      accept(
        'error',
        `Action '${opName}' expects ${expectedCount} argument(s) but got ${argumentCount}. Expected: ${explicitNames}`,
        {
          node,
          property: 'args',
          code: diagnosticCode('invalid_parameter_count'),
        }
      );
    }
  }

  /**
   * Validate that the correct number of parameters are provided.
   * Checks against required and optional parameters from the registry.
   */
  checkParameterCount(operation: OperationCall, accept: ValidationAcceptor): void {
    const opName = getOperationCallName(operation);
    const argumentCount = operation.args.length;

    // Feature 035: Skip parameter count validation for addController
    // (handled by checkControllerCall instead)
    if (opName === 'addController') {
      return;
    }

    const implicitArgs = implicitArguments(operation);

    // Check if this is an action call (local, library, or imported by name or
    // alias), in Program and Library files alike
    const action = findCallableActionByName(this.services, opName, operation);
    if (action) {
      this.reportActionParameterCountError(
        opName,
        action.parameters,
        argumentCount,
        operation,
        accept,
        implicitArgs
      );
      return;
    }

    // Only validate built-in operations if not an action
    if (!hasOperation(opName, operation)) {
      return;
    }

    const signature = getOperationSignature(opName, operation)!;

    // Use compiler validation logic
    const error = validateParameterCount(signature, argumentCount);

    if (error) {
      const message = formatValidationMessage(error.message, error.hint);

      accept('error', message, {
        node: operation,
        property: 'args',
        code: error.code.toLowerCase(),
      });
    }
  }

  /**
   * The types of the arguments of a call, as far as they are known before the presentation plays
   * (spec 070): `$operationdata` chains and the like fit everything. An action call is checked
   * against what the action does with the argument.
   */
  checkParameterTypes(call: OperationCall, accept: ValidationAcceptor): void {
    const action = findCallableActionByName(this.services, getOperationCallName(call), call);
    if (action) {
      this.checkActionArguments(action, call, accept);
      return;
    }
    const receiver = receiverOf(call);
    if (!receiver) return; // Unknown: reported by the checks of names
    const { signature, from } = receiver;
    call.args.slice(from).forEach((argument, index) => {
      if (signature.parameters[index]?.name === SEPARATELY_CHECKED[signature.systemName]) return;
      const place = { node: call, property: 'args', index: index + from };
      for (const problem of operationArgumentProblems(signature, index, argument, call)) {
        this.report(problem, place, accept);
      }
    });
    const problem = callProblem(signature, call.args.slice(from), call);
    if (problem) this.report(problem, { node: call, property: 'args' }, accept);
  }

  private checkActionArguments(
    action: ActionDefinition,
    call: OperationCall,
    accept: ValidationAcceptor
  ): void {
    const implicit = implicitArguments(call);
    const parameters = action.parameters.slice(implicit);
    if (call.args.length !== parameters.length) return; // checkParameterCount
    const isEvent = isEventCall(call);
    parameters.forEach((parameter, index) => {
      const place = { node: call, property: 'args', index };
      for (const problem of actionArgumentProblems(
        action,
        parameter,
        call.args[index],
        call,
        isEvent
      )) {
        this.report(problem, place, accept);
      }
    });
    const stagger = call.$container;
    const [item] = action.parameters;
    if (implicit === 0 || !item || !isStaggerBlock(stagger)) return;
    for (const { value, node } of itemsOf(stagger.items)) {
      const place = value === node ? undefined : { node };
      for (const problem of actionArgumentProblems(action, item, value, call, false, place)) {
        this.report(problem, { node }, accept);
      }
    }
  }

  /** `requestAction("show") startAction({ card: 1 })`: the values are the parameters of that action */
  checkStartedAction(call: OperationCall, accept: ValidationAcceptor): void {
    const [data] = call.args;
    if (getOperationCallName(call) !== 'startAction' || calledAction(call)) return;
    if (data && !isObjectLiteral(data)) return;
    const siblings = (
      call.$container as unknown as Record<string, readonly AstNode[] | undefined> | undefined
    )?.[call.$containerProperty ?? ''];
    const requested = (Array.isArray(siblings) ? siblings.slice(0, call.$containerIndex) : [])
      .filter(isOperationCall)
      .filter(each => calledAction(each) || getOperationCallName(each) === 'requestAction')
      .pop();
    // A normal call asks for an action too
    const name =
      requested && !calledAction(requested) ? constantString(requested.args[0]) : undefined;
    const action = name && findCallableActionByName(this.services, name, call);
    if (!action) return;
    const given = data?.properties ?? [];
    for (const parameter of action.parameters) {
      const property = given.find(({ key }) => String(key) === parameter.name);
      if (property) {
        for (const problem of actionArgumentProblems(
          action,
          parameter,
          property.value,
          call,
          false
        )) {
          this.report(problem, { node: property, property: 'value' }, accept);
        }
        continue;
      }
      accept('error', `'startAction' gives action '${name}' no '${parameter.name}'`, {
        node: call,
        code: diagnosticCode('invalid_parameter_count'),
      });
    }
    if (!this.services.validation.Settings.types) return;
    const names = action.parameters.map(each => each.name);
    for (const property of given) {
      const key = String(property.key);
      if (names.includes(key) || readsOperationData(action, key)) continue;
      const suggestions = findSimilar(key, names);
      const code = diagnosticCode('unknown-field');
      const hint = suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : '';
      accept('warning', `Action '${name}' has no parameter '${key}'${hint}`, {
        node: property,
        property: 'key' as never,
        code,
        ...(suggestions.length > 0 && { data: { code, suggestions } }),
      });
    }
  }

  private report(
    { severity, message, suggestions, place, isRefused }: ArgumentProblem,
    argument: DiagnosticInfo<AstNode>,
    accept: ValidationAcceptor
  ): void {
    if (severity === 'warning' && !this.services.validation.Settings.types) return;
    const code = diagnosticCode(isRefused ? 'refused-value' : 'parameter_type');
    const data = suggestions.length > 0 ? { data: { code, suggestions } } : {};
    accept(severity, message, { ...(place ?? argument), code, ...data } as DiagnosticInfo<AstNode>);
  }
}

/** Whether `action` can use operation data with this name: an operation in it, or an expression */
const readsOperationData = (action: ActionDefinition, name: string): boolean =>
  mentionOf(name).test(action.$cstNode?.text ?? name) ||
  AstUtils.streamAllContents(action)
    .filter(isOperationCall)
    .some(
      call =>
        calledAction(call) !== undefined ||
        getOperationSignature(getOperationCallName(call), call)?.dependencies.some(
          dependency => dependency.name === name
        )
    );
