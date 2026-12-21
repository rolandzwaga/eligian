/**
 * The teardown predicate of `eligian smoke` (spec 060 phase 1 FR-020; plan §12, C-7): a
 * CanvasController detached while its renderer's setup was still pending is reported by Eligius
 * as a runtime error, but it is a teardown, never a smoke problem.
 */
import { describe, expect, it } from 'vitest';
import { isTeardownReport, TEARDOWN_MESSAGE } from '../smoke/teardown.js';

describe('isTeardownReport', () => {
  it('the detach message, alone and embedded', () => {
    expect(isTeardownReport(TEARDOWN_MESSAGE)).toBe(true);
    expect(
      isTeardownReport(
        "Error in action start 'timeline-action-1-3' at operation 'addControllerToElement' (index 2): CanvasController: detached before renderer setup finished"
      )
    ).toBe(true);
  });

  it('other CanvasController messages', () => {
    expect(isTeardownReport("CanvasController: could not create a '2d' context")).toBe(false);
    expect(isTeardownReport('')).toBe(false);
  });
});
