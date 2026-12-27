/** The options of `eligian render` (spec 063): what they mean, and what is wrong with them. */
import type { IEngineConfiguration } from 'eligius';

export interface FrameRange {
  /** The number of the first frame of the video, counted from the start of the timeline */
  readonly first: number;
  /** One past the last */
  readonly end: number;
}

/** H.264 goes to 4096 on a side in the levels that players know */
const MAX_SIDE = 4096;

/** `1920x1080` */
export function parseSize(text: string): { width: number; height: number } | undefined {
  const match = /^(\d+)x(\d+)$/i.exec(text);
  if (!match) return undefined;
  const [width, height] = [Number(match[1]), Number(match[2])];
  // Colour is stored per four pixels
  const fits = (side: number) => side >= 16 && side <= MAX_SIDE && side % 2 === 0;
  return fits(width) && fits(height) ? { width, height } : undefined;
}

export function parseFps(text: string): number | undefined {
  const fps = Number(text);
  return Number.isInteger(fps) && fps >= 1 && fps <= 120 ? fps : undefined;
}

/** A position in seconds: `12.5` or `12.5s` */
export function parsePosition(text: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)s?$/.exec(text);
  return match ? Number(match[1]) : undefined;
}

/** Why the first timeline of the program cannot be rendered; undefined when it can. */
export function whyNotRendered(config: IEngineConfiguration): string | undefined {
  const [timeline] = config.timelines;
  if (!timeline) return 'the program has no timeline';
  const name = `timeline "${timeline.uri}"`;
  // It lasts as long as the video or the recording, which the browser knows
  if (timeline.type === 'mediaplayer') return undefined;
  if ((timeline.positionSource?.systemName ?? 'RafPositionSource') !== 'RafPositionSource') {
    return `${name} is moved by the viewer, and a video has none: render needs raf, video or audio`;
  }
  if (!(timeline.duration > 0)) {
    return `${name} has no length: a program that opens with a menu waits for a click`;
  }
  return undefined;
}

/** The frames of `from` up to `to`, or what is wrong with the two. */
export function frameRange(
  duration: number,
  fps: number,
  from = 0,
  to = duration
): FrameRange | string {
  if (to > duration) return `--to ${to} is past the end of the timeline (${duration}s)`;
  if (from >= to)
    return `--from ${from} is not before ${to === duration ? 'the end' : '--to'} (${to}s)`;
  // 0.1 * 30 is 3.0000000000000004, which is not a fourth frame
  const frame = (seconds: number) => Math.ceil(Number((seconds * fps).toFixed(6)));
  const first = frame(from);
  return { first, end: Math.max(frame(to), first + 1) };
}
