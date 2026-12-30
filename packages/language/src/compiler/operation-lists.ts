/** Which lists of operations a compiled configuration has: one fact about its shape, once. */
import type { IEngineConfiguration } from 'eligius';
import type { EligianMapActionKind } from './eligian-map.js';

type Operations = IEngineConfiguration['actions'][number]['startOperations'];

export interface OperationList {
  /** Of the action the list is of */
  readonly id: string;
  readonly name: string;
  readonly kind: EligianMapActionKind;
  readonly phase: 'start' | 'end';
  readonly operations: Operations;
  /** Where the list is in the configuration: `timelines[0].timelineActions[2].endOperations` */
  readonly path: string;
}

/** Every list of operations: of the init, the named, the event and the timeline actions. */
export function operationLists(config: IEngineConfiguration): OperationList[] {
  const listsOf = (
    kind: EligianMapActionKind,
    prefix: string,
    actions:
      | readonly {
          readonly id: string;
          readonly name: string;
          readonly startOperations: Operations;
          readonly endOperations?: Operations;
        }[]
      | undefined
  ): OperationList[] =>
    (actions ?? []).flatMap(({ id, name, startOperations, endOperations }, index) => {
      const at = `${prefix}[${index}]`;
      const action = { id, name, kind };
      return [
        {
          ...action,
          phase: 'start' as const,
          operations: startOperations ?? [],
          path: `${at}.startOperations`,
        },
        ...(endOperations
          ? [
              {
                ...action,
                phase: 'end' as const,
                operations: endOperations,
                path: `${at}.endOperations`,
              },
            ]
          : []),
      ];
    });
  return [
    ...listsOf('init', 'initActions', config.initActions),
    ...listsOf('action', 'actions', config.actions),
    ...listsOf('event', 'eventActions', config.eventActions),
    ...(config.timelines ?? []).flatMap((timeline, index) =>
      listsOf('timeline', `timelines[${index}].timelineActions`, timeline.timelineActions)
    ),
  ];
}
