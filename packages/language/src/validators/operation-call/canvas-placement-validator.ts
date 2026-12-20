import type { ValidationAcceptor } from 'langium';
import {
  InlineEndableAction,
  isStringLiteral,
  type OperationCall,
  SequenceBlock,
  SequenceItem,
  StaggerBlock,
  TimedEvent,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { operationListOwner } from '../../utils/operation-list-owner.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';

/**
 * `<owner $type>.<list property>` of the grammar's TimelineEvent owners
 * (`TimedEvent`, `SequenceBlock`, `StaggerBlock`, with their start and end lists).
 * `on enter` / `on leave`, `init`, action bodies and event actions are not in it
 * (spec 060 FR-024).
 */
const TIMELINE_EVENT_LISTS: ReadonlySet<string> = new Set([
  `${TimedEvent.$type}.${TimedEvent.action}`, // a bare call, or a bare for / if
  `${InlineEndableAction.$type}.${InlineEndableAction.startOperations}`,
  `${InlineEndableAction.$type}.${InlineEndableAction.endOperations}`,
  `${SequenceItem.$type}.${SequenceItem.startOps}`,
  `${SequenceItem.$type}.${SequenceItem.endOps}`,
  `${SequenceBlock.$type}.${SequenceBlock.prelude}`,
  `${SequenceBlock.$type}.${SequenceBlock.postlude}`,
  `${StaggerBlock.$type}.${StaggerBlock.startOps}`,
  `${StaggerBlock.$type}.${StaggerBlock.endOps}`,
]);

const CANVAS_IN_TIMELINE_MESSAGE =
  "A CanvasController attached by a timeline event is created again on every loop wrap and backward seek, a browser keeps only about 16 live WebGL contexts, and engine.init() waits for a renderer's setup only in init. Move it to the program's `init` block.";

/**
 * Whether `call` sits in an operation list of a timeline event, looking
 * through for / if / else / with (spec 060 FR-024).
 */
export function isCanvasControllerInTimelineEvent(call: OperationCall): boolean {
  const at = operationListOwner(call);
  return at !== undefined && TIMELINE_EVENT_LISTS.has(`${at.owner.$type}.${at.property}`);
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
