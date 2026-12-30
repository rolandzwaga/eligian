import type { ValidationAcceptor } from 'langium';
import type { EligianServices } from '../eligian-module.js';
import type { OperationCall, TimedEvent } from '../generated/ast.js';
import { BaseValidator } from './base-validator.js';
import { CanvasPlacementValidator } from './operation-call/canvas-placement-validator.js';
import { ChoreographyValidator } from './operation-call/choreography-validator.js';
import { CssParameterValidator } from './operation-call/css-parameter-validator.js';
import { FrameParameterValidator } from './operation-call/frame-parameter-validator.js';
import { LabelParameterValidator } from './operation-call/label-parameter-validator.js';
import { ListenerActionValidator } from './operation-call/listener-action-validator.js';
import { OperationExistenceValidator } from './operation-call/operation-existence-validator.js';
import { ParameterValidator } from './operation-call/parameter-validator.js';
import { RendererValidator } from './operation-call/renderer-validator.js';
import { SetDataValidator } from './operation-call/set-data-validator.js';

/**
 * Validations for operation calls (Eligius operations, action calls, CSS/label parameters).
 *
 * Thin delegator (W1 decomposition): the former ~1038-line monolith is split into
 * four collaborating, independently-testable validators grouped by check family —
 * existence/resolution, parameter count/type, CSS class/selector, and
 * controller/label-ID parameters. This class keeps the single registered DI
 * surface (`services.validation.EligianValidator.operationCall`) so the
 * `OperationCall` check map in {@link registerValidationChecks} is unchanged;
 * each registered method forwards to the owning collaborator.
 */
export class OperationCallValidator extends BaseValidator {
  private readonly existence: OperationExistenceValidator;
  private readonly parameters: ParameterValidator;
  private readonly css: CssParameterValidator;
  private readonly labels: LabelParameterValidator;
  private readonly listeners: ListenerActionValidator;
  private readonly setData: SetDataValidator;
  private readonly frameParameters: FrameParameterValidator;
  private readonly canvasPlacement: CanvasPlacementValidator;
  private readonly renderers: RendererValidator;
  private readonly choreographies: ChoreographyValidator;

  constructor(
    services: EligianServices,
    labels: LabelParameterValidator = new LabelParameterValidator(services)
  ) {
    super(services);
    this.existence = new OperationExistenceValidator(services);
    this.parameters = new ParameterValidator(services);
    this.css = new CssParameterValidator(services);
    this.labels = labels;
    this.listeners = new ListenerActionValidator(services);
    this.setData = new SetDataValidator(services);
    this.frameParameters = new FrameParameterValidator(services);
    this.canvasPlacement = new CanvasPlacementValidator(services);
    this.renderers = new RendererValidator(services);
    this.choreographies = new ChoreographyValidator(services);
  }

  checkSetDataTargets(operation: OperationCall, accept: ValidationAcceptor): void {
    this.setData.checkSetDataTargets(operation, accept);
  }

  checkOperationExists(operation: OperationCall, accept: ValidationAcceptor): void {
    this.existence.checkOperationExists(operation, accept);
  }

  checkTimelineOperationCall(call: OperationCall, accept: ValidationAcceptor): void {
    this.existence.checkTimelineOperationCall(call, accept);
  }

  checkEndableCallsEnd(event: TimedEvent, accept: ValidationAcceptor): void {
    this.existence.checkEndableCallsEnd(event, accept);
  }

  checkParameterCount(operation: OperationCall, accept: ValidationAcceptor): void {
    this.parameters.checkParameterCount(operation, accept);
  }

  checkParameterTypes(operation: OperationCall, accept: ValidationAcceptor): void {
    this.parameters.checkParameterTypes(operation, accept);
  }

  checkClassNameParameter(operation: OperationCall, accept: ValidationAcceptor): void {
    this.css.checkClassNameParameter(operation, accept);
  }

  checkSelectorParameter(operation: OperationCall, accept: ValidationAcceptor): void {
    this.css.checkSelectorParameter(operation, accept);
  }

  /** Idea #18: selectors and class names passed through action parameters. */
  checkActionCallCssArguments(operation: OperationCall, accept: ValidationAcceptor): void {
    this.css.checkActionCallCssArguments(operation, accept);
  }

  checkControllerCall(operation: OperationCall, accept: ValidationAcceptor): void {
    this.labels.checkControllerCall(operation, accept);
  }

  /** Spec 058 FR-055: action names in listener-controller action lists. */
  checkListenerActionNames(operation: OperationCall, accept: ValidationAcceptor): void {
    this.listeners.checkListenerActionNames(operation, accept);
  }

  checkLabelIDParameter(operation: OperationCall, accept: ValidationAcceptor): void {
    this.labels.checkLabelIDParameter(operation, accept);
  }

  /** Spec 060 FR-007: PinnedLabelController's anchor is a point or a named anchor. */
  checkPinnedLabelAnchor(operation: OperationCall, accept: ValidationAcceptor): void {
    this.frameParameters.checkPinnedLabelAnchor(operation, accept);
  }

  /** Spec 060 FR-010–FR-012: animateParameter sits in a timeline action's start operations. */
  checkAnimateParameterPlacement(operation: OperationCall, accept: ValidationAcceptor): void {
    this.frameParameters.checkAnimateParameterPlacement(operation, accept);
  }

  /** Spec 060 FR-015: the target of setParameter / animateParameter is declared. */
  checkParameterTarget(operation: OperationCall, accept: ValidationAcceptor): void {
    this.frameParameters.checkParameterTarget(operation, accept);
  }

  /** Spec 060 phase 3 FR-029: PinnedLabelController's target is a declared CanvasController target. */
  checkProjectionTarget(operation: OperationCall, accept: ValidationAcceptor): void {
    this.frameParameters.checkProjectionTarget(operation, accept);
  }

  /** Spec 060 FR-024: a CanvasController attached by a timeline event is a warning. */
  checkCanvasControllerPlacement(operation: OperationCall, accept: ValidationAcceptor): void {
    this.canvasPlacement.checkCanvasControllerPlacement(operation, accept);
  }

  /** Spec 060 phase 3 FR-005: a CanvasController's renderer is a declared literal. */
  checkCanvasRenderer(operation: OperationCall, accept: ValidationAcceptor): void {
    this.renderers.checkCanvasRenderer(operation, accept);
  }

  /** Eligius 4.7: the choreography a `runChoreography` names is declared. */
  checkChoreographyName(operation: OperationCall, accept: ValidationAcceptor): void {
    this.choreographies.checkChoreographyName(operation, accept);
  }
}
