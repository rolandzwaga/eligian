/**
 * The teardown predicate of `eligian smoke` (spec 060 phase 1 FR-020; plan §12, C-7).
 *
 * Import constraint: declarations only, no imports and no output (it is in `eligian mcp`'s static
 * graph, whose stdout carries protocol frames only).
 */

/** Eligius' CanvasController message when it is detached while its renderer's setup is pending. */
export const TEARDOWN_MESSAGE = 'CanvasController: detached before renderer setup finished';

/** A runtime report that is a detach during renderer setup: never a smoke problem (FR-020, R-4). */
export function isTeardownReport(message: string): boolean {
  return message.includes(TEARDOWN_MESSAGE);
}
