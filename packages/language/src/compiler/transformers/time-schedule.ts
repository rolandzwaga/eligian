/**
 * Timeline scheduling arithmetic, shared by the compiler (timeline-transformer.ts)
 * and the IDE's time resolver (time-resolver.ts), so the times shown in the
 * editor are the times that are compiled (audit feature idea #4).
 *
 * All times are in seconds. Each event starts from the end of the previous
 * one ("base"): relative times (`+2s`) are offsets from it, sequences run from
 * it, staggers start their first item at it.
 */

export interface TimeSpan {
  readonly start: number;
  readonly end: number;
}

/**
 * An open range (`at 5s.. [ … ]`, open stagger items): a start and no end. It
 * runs until the timeline is left, is not counted in the timeline's duration
 * and is not "the previous event" of the event after it.
 */
export interface OpenTimeSpan {
  readonly start: number;
  readonly end?: undefined;
  readonly open: true;
}

/** The span of a timeline event: closed, or open. */
export type EventSpan = TimeSpan | OpenTimeSpan;

export const isOpenSpan = (span: EventSpan): span is OpenTimeSpan => span.end === undefined;

/** `at <start>..`: an open range. */
export function openEventSpan(start: number): OpenTimeSpan {
  return { start: roundTime(start), open: true };
}

/** Round away floating-point drift (0.1 + 0.2 = 0.30000000000000004 → 0.3). */
export const roundTime = (seconds: number): number => Math.round(seconds * 1e6) / 1e6;

/** A time for display: `5s`, `23.9s`, `0.3s` (rounded like {@link roundTime}). */
export const formatSeconds = (seconds: number): string => `${roundTime(seconds)}s`;

/** `at <start>..<end>` or `at <start> for <duration>`. */
export function timedEventSpan(start: number, end: number): TimeSpan {
  return { start: roundTime(start), end: roundTime(end) };
}

/** `at <start> for <duration>`: the end is start + duration. */
export function timedEventSpanFor(start: number, duration: number): TimeSpan {
  const roundedStart = roundTime(start);
  return { start: roundedStart, end: roundTime(roundedStart + duration) };
}

/** `sequence { a() for 2s  b() for 3s }`: items run back to back from `base`. */
export function sequenceSpans(base: number, durations: readonly number[]): TimeSpan[] {
  const spans: TimeSpan[] = [];
  let current = base;
  for (const duration of durations) {
    const end = roundTime(current + duration);
    spans.push({ start: current, end });
    current = end;
  }
  return spans;
}

/** `stagger <delay> <items> ... for <duration>`: item i starts at base + i × delay. */
export function staggerSpans(
  base: number,
  delay: number,
  duration: number,
  count: number
): TimeSpan[] {
  return Array.from({ length: count }, (_, i) => {
    const start = roundTime(base + i * delay);
    return { start, end: roundTime(start + duration) };
  });
}

/** `stagger <delay> <items> at <anchor>.. [ … ]`: open items, item i starts at base + i × delay. */
export function openStaggerSpans(base: number, delay: number, count: number): OpenTimeSpan[] {
  return Array.from({ length: count }, (_, i) => openEventSpan(base + i * delay));
}

/**
 * The base of the next event: the end of the last span, or `base` when there
 * are none or the last one is open (an open range leaves the base alone).
 */
export function nextBase(base: number, spans: readonly EventSpan[]): number {
  const last = spans.length > 0 ? spans[spans.length - 1] : undefined;
  return last === undefined || isOpenSpan(last) ? base : last.end;
}

/** The inferred timeline duration: the latest end of any closed event (open ranges have none). */
export function inferredDuration(spans: readonly EventSpan[]): number {
  return spans.reduce((max, span) => (isOpenSpan(span) ? max : Math.max(max, span.end)), 0);
}
