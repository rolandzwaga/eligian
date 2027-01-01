/** Per timeline, whether what `on enter` attaches is removed by `on leave`. */

import type { IEngineConfiguration } from 'eligius';
import { type ActionBody, type WalkEvent, walkOperations } from './config-walk.js';
import { LIFECYCLE_ACTION_NAME } from './constants.js';

export interface ControllerBalance {
  /** The timeline's uri */
  readonly timeline: string;
  /** `${selector} ${controller}`, sorted */
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly unresolved: readonly string[];
}

const controllerKey = (event: WalkEvent): string =>
  `${String(event.selector)} ${String('controller' in event ? event.controller : undefined)}`;

/** Per timeline: the controllers its lifecycle action adds (start) and removes (end). */
export function controllerBalance(config: IEngineConfiguration): readonly ControllerBalance[] {
  const actions = new Map<string, ActionBody>(
    (config.actions ?? []).map(action => [action.name, action])
  );
  return config.timelines.map(timeline => {
    const lifecycle = timeline.timelineActions.find(
      action => action.name === LIFECYCLE_ACTION_NAME
    );
    if (lifecycle === undefined) {
      return { timeline: timeline.uri, added: [], removed: [], unresolved: [] };
    }
    const enter = walkOperations(lifecycle.startOperations, actions);
    const leave = walkOperations(lifecycle.endOperations, actions);
    return {
      timeline: timeline.uri,
      added: enter.events
        .filter(event => event.kind === 'controller-added')
        .map(controllerKey)
        .sort(),
      removed: leave.events
        .filter(event => event.kind === 'controller-removed')
        .map(controllerKey)
        .sort(),
      unresolved: [...new Set([...enter.unresolved, ...leave.unresolved])],
    };
  });
}
