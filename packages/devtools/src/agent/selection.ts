import type { TracedOperation } from '../protocol.js';

const SELECTION = 'selectedElement';

/** Whether the operation took the selected element away from the ones after it. */
export const dropsSelection = ({ status, values }: TracedOperation): boolean =>
  status === 'done' &&
  values.some(({ key, before, after }) => key === SELECTION && before !== null && after === null);

const hasSelection = ({ values }: TracedOperation) =>
  values.some(({ key, before }) => key === SELECTION && before !== null);

/**
 * The operation that took the selected element away before `operation` ran: undefined when there
 * is one, or never was. Follows the operation data: back through the own run, then on before the
 * `startAction` that started the run. A called action works on a copy, so what it drops is only
 * gone for itself.
 */
export function whatDroppedSelection(
  operations: readonly TracedOperation[],
  operation: TracedOperation
): TracedOperation | undefined {
  if (hasSelection(operation)) return undefined;
  let from: TracedOperation | undefined = operation;
  while (from) {
    const { run, seq, caller }: TracedOperation = from;
    const drops = operations.filter(
      item => item.run === run && item.seq < seq && dropsSelection(item)
    );
    if (drops.length > 0) return drops[drops.length - 1];
    from = operations.find(item => item.seq === caller);
  }
  return undefined;
}
