/**
 * What a compiled program does to the elements of its page, as far as its accessibility goes: the
 * controllers it attaches, the texts and attributes it sets, and where it moves the focus. What a
 * click or a key starts (`run action()`) counts too.
 */
import type { IEngineConfiguration } from 'eligius';
import {
  type ActionBody,
  type OperationData,
  type WalkEvent,
  type WalkedOperation,
  walkOperations,
} from '../compiler/controller-balance.js';
import type { EligianMap, EligianMapAction } from '../compiler/eligian-map.js';

export type EffectLocation = EligianMapAction['location'];

export type Effect = WalkEvent & {
  readonly location: EffectLocation;
  /** In a timed event of a timeline, which a seek starts as well as playing does */
  readonly timed: boolean;
};

/** The name of the timeline action `on enter` / `on leave` compile to */
const LIFECYCLE_ACTION = 'timeline-lifecycle';
/** A value the engine resolves at runtime */
const RUNTIME_CHAIN = /\$(?:operationdata|globaldata|scope)\./;

/** A selector that is known here: not from an item of a loop or from a click */
export const isKnown = (selector: unknown): selector is string =>
  typeof selector === 'string' && !RUNTIME_CHAIN.test(selector);

/** The actions that a listener starts, with the arguments of the call */
export function listenerActions(data: OperationData): {
  readonly names: readonly string[];
  readonly key: string;
} {
  const names = Array.isArray(data.actions)
    ? data.actions.filter((name): name is string => typeof name === 'string')
    : [];
  return { names, key: JSON.stringify([names, data.actionOperationData ?? {}]) };
}

export function programEffects(config: IEngineConfiguration, map: EligianMap): Effect[] {
  const actions = new Map<string, ActionBody>(
    (config.actions ?? []).map(action => [action.name, action])
  );
  const effects: Effect[] = [];
  const started = new Set<string>();

  /** `locate`: where the operation at this index is in the source */
  const visit = (
    operations: readonly WalkedOperation[],
    timed: boolean,
    locate: (at: number) => EffectLocation
  ) => {
    for (const event of walkOperations(operations, actions).events) {
      const location = locate(event.at);
      effects.push({ ...event, location, timed });
      if (event.kind !== 'controller-added') continue;
      const { names, key } = listenerActions(event.data);
      const run = JSON.stringify([event.selector, key]);
      if (names.length === 0 || started.has(run)) continue;
      started.add(run);
      const { actionOperationData } = event.data;
      visit(
        [
          { systemName: 'selectElement', operationData: { selector: event.selector } },
          ...names.flatMap(systemName => [
            { systemName: 'requestAction', operationData: { systemName } },
            { systemName: 'startAction', operationData: { actionOperationData } },
          ]),
        ],
        false,
        () => location
      );
    }
  };

  const visitAction = (
    { id, startOperations, endOperations }: ActionBody & { readonly id: string },
    timed: boolean
  ) => {
    const mapped = map.actions[id];
    visit(startOperations, timed, at => mapped?.start[at]?.location ?? mapped?.location);
    visit(endOperations ?? [], timed, at => mapped?.end[at]?.location ?? mapped?.location);
  };

  for (const action of config.initActions ?? []) visitAction(action, false);
  for (const action of config.eventActions ?? []) visitAction(action, false);
  for (const { timelineActions } of config.timelines) {
    for (const action of timelineActions) visitAction(action, action.name !== LIFECYCLE_ACTION);
  }
  return effects;
}
