/** Where the timeline view puts things. Pure, so it is tested without a DOM. */
import type { ActionDescription, TimelineDescription, TracedOperation } from '../protocol.js';

export interface Bar {
  readonly action: ActionDescription;
  readonly lane: number;
}

/** The end of the axis: the duration, or the last thing on the timeline when that is later. */
export function axisEnd(timeline: TimelineDescription, liveDuration: number | null): number {
  return Math.max(
    liveDuration ?? timeline.duration ?? 0,
    ...timeline.actions.map(({ start, end }) => end ?? start),
    ...timeline.routes.map(({ position }) => position)
  );
}

/** Puts actions that overlap in lanes below each other, in as few lanes as possible. */
export function packLanes(actions: readonly ActionDescription[]): Bar[] {
  const laneEnds: number[] = [];
  return [...actions]
    .sort((a, b) => a.start - b.start)
    .map(action => {
      const free = laneEnds.findIndex(end => end <= action.start);
      const lane = free === -1 ? laneEnds.length : free;
      laneEnds[lane] = action.end ?? Number.POSITIVE_INFINITY;
      return { action, lane };
    });
}

/** Whether the position lies in the action's range: its start counts, its end does not. */
export function covers({ start, end }: ActionDescription, position: number): boolean {
  return start <= position && (end === null || position < end);
}

export const percent = (value: number, end: number): number =>
  end > 0 ? Math.min(100, Math.max(0, (value / end) * 100)) : 0;

const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];

/** The positions of the axis labels, at most eleven. */
export function ticks(end: number): number[] {
  if (end <= 0) return [];
  const step = STEPS.find(candidate => end / candidate <= 10) ?? end / 10;
  return Array.from({ length: Math.floor(end / step + 1e-9) + 1 }, (_, index) =>
    Number((index * step).toFixed(2))
  );
}

/** `7.25s`, and `1:07.25` from a minute on. */
export function formatPosition(seconds: number, digits = 2): string {
  // First rounded, then split: 59.999 is a full minute
  const rounded = Number(seconds.toFixed(digits));
  if (rounded < 60) return `${rounded.toFixed(digits)}s`;
  const minutes = Math.floor(rounded / 60);
  const rest = (rounded - minutes * 60).toFixed(digits);
  return `${minutes}:${rest.padStart(digits > 0 ? digits + 3 : 2, '0')}`;
}

/** The text without trailing zeros: `7s`, `7.5s`. */
export function formatShort(seconds: number): string {
  const rounded = Number(seconds.toFixed(2));
  return rounded < 60 ? `${rounded}s` : formatPosition(rounded, rounded % 1 ? 2 : 0);
}

/** How an operation that is not done went. */
export const statusText = ({ status }: Pick<TracedOperation, 'status'>): string =>
  status === 'unfollowed' ? 'still running when the recording stopped' : status;
