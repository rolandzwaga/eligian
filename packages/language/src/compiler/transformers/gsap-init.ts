/**
 * The generated init action that loads GSAP (Eligius 4.7).
 *
 * `tween` and `runChoreography` import GSAP on first use and show nothing until
 * it is there, so a presentation that opens on a deep link would first show the
 * elements without their animations. `engine.init()` waits for init actions, so
 * a program that uses one of them gets one `loadGsap` there. A `loadGsap` in the
 * program's own `init` block replaces it.
 */
import type { EndableActionIR, OperationConfigIR, TimelineConfigIR } from '../types/eligius-ir.js';

/** The operations that show a GSAP animation; both only work in a timeline action. */
const GSAP_OPERATIONS: ReadonlySet<string> = new Set(['tween', 'runChoreography']);

/** The first operation of the timelines that needs GSAP, in program order. */
function firstGsapOperation(timelines: readonly TimelineConfigIR[]): OperationConfigIR | undefined {
  for (const timeline of timelines) {
    for (const action of timeline.timelineActions) {
      const found = action.startOperations.find(op => GSAP_OPERATIONS.has(op.systemName));
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * The `init-gsap` action, located at the first operation that needs it, or
 * undefined when no timeline does or the program's init block loads GSAP itself.
 */
export function gsapInitAction(
  timelines: readonly TimelineConfigIR[],
  initBlock: EndableActionIR | undefined
): EndableActionIR | undefined {
  const needs = firstGsapOperation(timelines);
  if (!needs) return undefined;
  if (initBlock?.startOperations.some(op => op.systemName === 'loadGsap')) return undefined;
  return {
    id: crypto.randomUUID(),
    name: 'init-gsap',
    startOperations: [
      {
        id: crypto.randomUUID(),
        systemName: 'loadGsap',
        operationData: {},
        sourceLocation: needs.sourceLocation,
        origin: 'init-gsap',
      },
    ],
    endOperations: [],
    sourceLocation: needs.sourceLocation,
  };
}
