/**
 * What the CLI uses of the tool (`@eligian/devtools/agent`): the recorder in `eligian smoke`, the
 * agent in the pages of `eligian dev`, and the seek check of `eligian_inspect`. The CLI bundles these files, so nothing here may import
 * from the panel, or a package at runtime.
 */
export * from '../protocol.js';
export { type AgentHook, installAgent, momentOf } from './agent.js';
export {
  type CheckedPage,
  checkTimeline,
  loadsOf,
  PATH_LABELS,
  type ReportedDifference,
  type ReportedValue,
  type SeekReport,
  shownValue,
} from './check-timeline.js';
export { positionsOf } from './describe.js';
export * from './dom-state.js';
export { ElementHistory, type Moment } from './element-history.js';
export { preview } from './preview.js';
export { Recorder } from './recorder.js';
export { whatDroppedSelection } from './selection.js';
export { isRestless, restlessParts, settledStates } from './settle.js';
