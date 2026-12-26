/**
 * What the CLI uses of the tool (`@eligian/devtools/agent`): the recorder in `eligian smoke`, and
 * the agent in the pages of `eligian dev`. The CLI bundles these files, so nothing here may import
 * from the panel, or a package at runtime.
 */
export * from '../protocol.js';
export { type AgentHook, installAgent, momentOf } from './agent.js';
export * from './dom-state.js';
export { ElementHistory, type Moment } from './element-history.js';
export { preview } from './preview.js';
export { Recorder } from './recorder.js';
export { whatDroppedSelection } from './selection.js';
