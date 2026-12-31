/** Where the stage is among the stops and notes of the presentation. */
import type { SpeakerData, SpeakerNote, SpeakerStop } from '../speaker-data.js';

export interface Position {
  readonly timeline: string;
  readonly position: number;
}

/** A clock that was sent to 5 s may read 4.999 */
const TOLERANCE = 0.01;

const isReached = ({ position }: Position, at: Position) => position <= at.position + TOLERANCE;

function lastReached<T extends Position>(items: readonly T[], at: Position): T | undefined {
  return items.filter(item => item.timeline === at.timeline && isReached(item, at)).pop();
}

/** The stop the stage is in; none before the first of its timeline. */
export const currentStop = ({ stops }: SpeakerData, at: Position): SpeakerStop | undefined =>
  lastReached(stops, at);

export const currentNote = ({ notes }: SpeakerData, at: Position): SpeakerNote | undefined =>
  lastReached(notes, at);

export const nextNote = ({ notes }: SpeakerData, at: Position): SpeakerNote | undefined =>
  notes.find(note => note.timeline === at.timeline && !isReached(note, at));

const orderOf = ({ timelines }: SpeakerData, uri: string) =>
  timelines.findIndex(timeline => timeline.uri === uri);

/** The next stop, which may be on a later timeline. */
export function nextStop(data: SpeakerData, at: Position): SpeakerStop | undefined {
  const here = orderOf(data, at.timeline);
  return data.stops.find(stop => {
    const order = orderOf(data, stop.timeline);
    return order > here || (order === here && !isReached(stop, at));
  });
}

/** The stop before the one the stage is in. */
export function previousStop(data: SpeakerData, at: Position): SpeakerStop | undefined {
  const here = orderOf(data, at.timeline);
  const current = currentStop(data, at);
  return data.stops
    .filter(stop => {
      const order = orderOf(data, stop.timeline);
      return order < here || (order === here && isReached(stop, at) && stop !== current);
    })
    .pop();
}

/** `4:05`, `1:02:09`. */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const two = (value: number) => String(value).padStart(2, '0');
  const minutes = Math.floor(whole / 60);
  return minutes < 60
    ? `${minutes}:${two(whole % 60)}`
    : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(whole % 60)}`;
}
