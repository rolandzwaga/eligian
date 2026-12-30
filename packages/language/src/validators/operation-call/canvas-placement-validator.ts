import type { ValidationAcceptor } from 'langium';
import {
  isStringLiteral,
  isTimedEvent,
  type OperationCall,
  TimedEvent,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { operationListOwner } from '../../utils/operation-list-owner.js';
import { operationListInfo } from '../../utils/operation-lists.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';

const CANVAS_IN_TIMELINE_MESSAGE =
  "A CanvasController attached by a timeline event is created again on every loop wrap and backward seek, a browser keeps only about 16 live WebGL contexts, and engine.init() waits for a renderer's setup only in init. Move it to the program's `init` block.";

/**
 * Whether `call` sits in an operation list of a timeline event, looking
 * through for / if / else / with. `on enter` / `on leave`, `init`, action bodies and event
 * actions are not timeline events (spec 060 FR-024).
 */
export function isCanvasControllerInTimelineEvent(call: OperationCall): boolean {
  const at = operationListOwner(call);
  if (!at) return false;
  // `at … addController(…)`: a bare call, or one in a bare for / if
  if (isTimedEvent(at.owner)) return at.property === TimedEvent.action;
  return operationListInfo(at.owner, at.property)?.kind === 'event';
}

/** Where a `CanvasController` is attached (spec 060 phase 2, D7). */
export class CanvasPlacementValidator extends BaseValidator {
  /**
   * `addController("CanvasController", …)` in a timeline event is a warning at
   * its first argument (FR-024). Keys on the literal controller name only.
   */
  checkCanvasControllerPlacement(operation: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(operation) !== 'addController') return;
    const name = operation.args[0];
    if (!isStringLiteral(name) || name.value !== 'CanvasController') return;
    if (!isCanvasControllerInTimelineEvent(operation)) return;
    accept('warning', CANVAS_IN_TIMELINE_MESSAGE, {
      node: name,
      data: { code: diagnosticCode('canvas-controller-in-timeline') },
    });
  }
}
