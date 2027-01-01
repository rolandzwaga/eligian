import { positionsOf } from '@eligian/devtools/agent';
import type { ITimelineConfiguration } from 'eligius';

/** 0, every start and end of the timeline's events, and its end, in order. */
export const boundaries = ({ timelineActions, duration }: ITimelineConfiguration): number[] =>
  positionsOf(
    timelineActions.map(action => action.duration),
    [],
    duration
  );
