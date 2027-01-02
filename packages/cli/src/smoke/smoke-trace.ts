/**
 * The recording of a smoke run (spec 062 phase 5): the recorder of Eligius DevTools on the engine
 * that plays the walk, or the scenario when there is one.
 */
import { ElementHistory, type Moment, momentOf, preview, Recorder } from '@eligian/devtools/agent';
import type { EligianMap } from '@eligian/language';
import type { IDevtoolsEngine, IOperationObserver } from 'eligius';
import { buildSourceIndex } from '../dev/source-index.js';
import { describeTrace, type Trace, type TraceFilter } from '../trace/trace.js';

/** Far above what a presentation runs in one walk */
const MAX_OPERATIONS = 50_000;
/** The most elements whose history is shown */
const MAX_ELEMENTS = 10;

export interface SmokeTrace {
  /** What records the operations of an engine */
  readonly observerOf: (engine: IDevtoolsEngine) => IOperationObserver;
  /** After every step: the elements that the filter's selector matches now */
  readonly sample: () => void;
  /** Ends the recording */
  readonly finish: () => Trace;
}

/** Records what is played from now on. Throws on a selector that is none. */
export function startSmokeTrace(
  window: Window,
  filter: TraceFilter,
  source: {
    readonly map: EligianMap;
    readonly cwd: string;
    readonly timelineName: (uri: string) => string;
  }
): SmokeTrace {
  let now: () => Moment | null = () => null;
  const elements = new ElementHistory(window.document, () => now());
  const recorder = new Recorder(elements, MAX_OPERATIONS);
  /** Kept: a later timeline can take them out of the page */
  const matched = new Set<Element>();
  const find = (selector: string) => {
    try {
      return window.document.querySelectorAll(selector);
    } catch {
      throw new Error(`trace: "${selector}" is not a selector`);
    }
  };
  const sample = () => {
    if (filter.element === undefined) return;
    for (const element of find(filter.element)) {
      if (matched.size < MAX_ELEMENTS) matched.add(element);
    }
  };
  sample();

  let id = 0;
  elements.start();

  return {
    observerOf: registration => {
      now = () => momentOf(registration);
      return recorder.observerOf({ id: ++id, at: () => momentOf(registration) });
    },
    sample,
    finish: () => {
      elements.stop();
      const { operations, missed } = recorder.all();
      return describeTrace(
        {
          operations,
          missed,
          sources: buildSourceIndex(source.map),
          cwd: source.cwd,
          timelineName: source.timelineName,
          ...(filter.element === undefined
            ? {}
            : {
                elements: [...matched].map(element => ({
                  label: preview(element),
                  ...elements.of(element),
                })),
              }),
        },
        filter
      );
    },
  };
}
