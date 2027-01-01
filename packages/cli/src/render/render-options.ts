/** The options of `eligian render` (spec 063): what they mean, and what is wrong with them. */
import type { IEngineConfiguration } from 'eligius';
import { findLanguage } from 'eligius/metadata';
import { findTimeline, type NamedTimeline } from '../timeline-choice.js';
import type { ControlsOptions } from './page/controls.js';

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

/** What of the program the video shows */
export interface Choice extends NamedTimeline {
  /** Where on it the route lies, in seconds */
  readonly from?: number;
}

const listed = (names: readonly string[]) => names.map(name => `"${name}"`).join(', ');

/** The timeline that a route is on */
const findByUri = (timelines: readonly NamedTimeline[], uri: string): NamedTimeline =>
  timelines.find(({ timeline }) => timeline.uri === uri)!;

/** The timeline with a name, that of a route, or the first; or what is wrong with the name. */
export function chooseTimeline(
  { routes = [] }: Pick<IEngineConfiguration, 'routes'>,
  timelines: readonly NamedTimeline[],
  { timeline: name, route: routeName }: { readonly timeline?: string; readonly route?: string }
): Choice | string {
  if (routeName !== undefined) {
    const route = routes.find(route => route.name === routeName);
    if (!route) {
      return routes.length === 0
        ? '--route: the program has no routes'
        : `--route: there is no route "${routeName}". The routes: ${listed(routes.map(({ name }) => name))}`;
    }
    return { ...findByUri(timelines, route.timelineUri), from: route.position };
  }
  const chosen = name === undefined ? timelines[0] : findTimeline(timelines, name);
  if (chosen) return chosen;
  return name === undefined
    ? 'the program has no timeline'
    : `--timeline: there is no timeline "${name}". The timelines: ${listed(timelines.map(({ name }) => name))}`;
}

/** The language of the program that Eligius takes for this code, `fr` for `fr-FR`; or what is wrong with it. */
export function chooseLanguage(
  { availableLanguages, language }: IEngineConfiguration,
  wanted: string
): { readonly code: string } | string {
  const codes = availableLanguages.map(({ languageCode }) => languageCode);
  if (codes.length === 0) codes.push(language);
  const code = findLanguage(wanted, { configured: language, available: codes });
  if (code) return { code };
  return `--language: the program has no language "${wanted}". The languages: ${listed(codes)}`;
}

/** Why a timeline cannot be rendered; undefined when it can. */
export function whyNotRendered(
  { name: source, timeline }: NamedTimeline,
  others: readonly NamedTimeline[]
): string | undefined {
  const name = `timeline "${source}"`;
  // It lasts as long as the video or the recording, which the browser knows
  if (timeline.type === 'mediaplayer') return undefined;
  if ((timeline.positionSource?.systemName ?? 'RafPositionSource') !== 'RafPositionSource') {
    return `${name} is moved by the viewer, and a video has none: render needs raf, video or audio`;
  }
  if (!(timeline.duration > 0)) {
    const names = others.filter(other => !whyNotRendered(other, [])).map(({ name }) => name);
    const hint = names.length === 0 ? '' : `. Choose another one with --timeline: ${listed(names)}`;
    return `${name} has no length: a program that opens with a menu waits for a click${hint}`;
  }
  return undefined;
}

/** Where the player controls of a program are, for `page/controls.ts` */
export function controlsOf(config: IEngineConfiguration): ControlsOptions {
  const fills = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    if (Array.isArray(value)) {
      let selected: unknown;
      for (const { systemName, operationData } of value.filter(isOperation)) {
        if (systemName === 'selectElement') selected = operationData?.selector;
        // `addController` compiles to operations that get the controller by its name
        if (operationData?.systemName === 'ProgressbarController' && typeof selected === 'string') {
          fills.add(selected);
        }
      }
    }
    for (const part of Object.values(value)) walk(part);
  };
  walk(config);
  return { fills: [...fills], stages: config.timelines.map(({ selector }) => selector) };
}

const isOperation = (
  value: unknown
): value is { systemName?: string; operationData?: Record<string, unknown> } =>
  typeof value === 'object' && value !== null;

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
