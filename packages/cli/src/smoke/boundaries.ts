import type { ITimelineConfiguration } from 'eligius';

/** 0, every start and end of the timeline's events, and its end, in order. */
export function boundaries(timeline: ITimelineConfiguration): number[] {
  const times = new Set<number>([0]);
  for (const action of timeline.timelineActions) {
    const { start, end } = action.duration;
    if (start >= 0) times.add(start);
    if (end !== undefined && end >= 0) times.add(end);
  }
  if (timeline.duration > 0) times.add(timeline.duration);
  return [...times].sort((a, b) => a - b);
}
