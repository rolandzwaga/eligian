import type { IEngineConfiguration } from 'eligius';
import type { ActionDescription, TimelineDescription } from '../protocol.js';

type TimelineConfiguration = IEngineConfiguration['timelines'][number];
type ActionConfiguration = TimelineConfiguration['timelineActions'][number];
type OperationConfiguration = ActionConfiguration['startOperations'][number];

const MAX_SUMMARY_NAMES = 4;

function textOf(operation: OperationConfiguration, key: string): string | undefined {
  const value = (operation.operationData as Record<string, unknown> | undefined)?.[key];
  return typeof value === 'string' ? value : undefined;
}

/** `requestAction` is shown as the action it asks for, and the `startAction` after it left out. */
function operationNames(operations: readonly OperationConfiguration[]): string[] {
  return operations.map(operation => {
    const called = operation.systemName === 'requestAction' && textOf(operation, 'systemName');
    return called ? `requestAction ${called}` : operation.systemName;
  });
}

const PLUMBING = new Set(['selectElement', 'startAction', 'endAction', 'setOperationData']);

function summarize(operations: readonly OperationConfiguration[]): string {
  const selector = operations
    .filter(({ systemName }) => systemName === 'selectElement')
    .map(operation => textOf(operation, 'selector'))
    .find(text => text !== undefined);
  const names = operations
    .filter(({ systemName }) => !PLUMBING.has(systemName))
    .map(operation =>
      operation.systemName === 'requestAction'
        ? (textOf(operation, 'systemName') ?? 'requestAction')
        : operation.systemName
    );
  const unique = [...new Set(names)];
  const what =
    unique.slice(0, MAX_SUMMARY_NAMES).join(', ') +
    (unique.length > MAX_SUMMARY_NAMES ? ', …' : '');
  return [selector, what].filter(Boolean).join(' · ');
}

/** An action without an end runs until its timeline is left; Eligius reads a negative one so too. */
function endOf({ duration }: ActionConfiguration): number | null {
  const { end } = duration;
  return typeof end === 'number' && Number.isFinite(end) && end >= duration.start ? end : null;
}

function describeAction(action: ActionConfiguration): ActionDescription {
  const startOperations = action.startOperations ?? [];
  return {
    id: String(action.id),
    name: String(action.name),
    summary: summarize(startOperations),
    start: action.duration.start,
    end: endOf(action),
    startOperations: operationNames(startOperations),
    endOperations: operationNames(action.endOperations ?? []),
  };
}

export function describeTimelines(
  configuration: IEngineConfiguration,
  routes: readonly { name: string; timelineUri: string; position: number }[]
): TimelineDescription[] {
  return configuration.timelines.map(timeline => ({
    uri: timeline.uri,
    type: String(timeline.type),
    duration: timeline.duration > 0 ? timeline.duration : null,
    loop: timeline.loop === true,
    actions: (timeline.timelineActions ?? []).map(describeAction),
    routes: routes
      .filter(({ timelineUri }) => timelineUri === timeline.uri)
      .map(({ name, position }) => ({ name, position })),
  }));
}

/** Where something starts, ends or can be linked to on a timeline, in order. */
export const boundariesOf = ({ actions, routes, duration }: TimelineDescription): number[] =>
  positionsOf(
    actions,
    routes.map(({ position }) => position),
    duration
  );

/** 0, every start and end, the other positions and the end of the timeline, in order. */
export function positionsOf(
  ranges: readonly { readonly start: number; readonly end?: number | null }[],
  others: readonly number[],
  duration: number | null
): number[] {
  const positions = [
    0,
    ...ranges.flatMap(({ start, end }) => [start, end ?? 0]),
    ...others,
    duration ?? 0,
  ];
  return [...new Set(positions.filter(position => position >= 0))].sort((a, b) => a - b);
}
