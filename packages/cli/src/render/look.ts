/**
 * Pictures of a presentation at positions of a timeline (`eligian look`, and the MCP tool
 * `eligian_look`): the bundle in the installed Chrome or Edge, as for `eligian render`.
 *
 * A position is reached by a seek, not by playing up to it, so it also works on a timeline that
 * waits for a click, or that a viewer moves. After the seek the page's own time runs on a little,
 * for the CSS transitions; the presentation is paused.
 */
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { inflateSync } from 'node:zlib';
import type { IEngineConfiguration } from 'eligius';
import { findBrowser, launchBrowser } from './browser.js';
import type { LayoutFinding } from './page/layout-findings.js';
import type { LookAnswer, StartAnswer } from './page/render-page.js';
import {
  buildBundle,
  createReporter,
  openPresentation,
  orRefuse,
  RenderError,
  serveDirectory,
} from './render.js';
import { chooseLanguage, chooseTimeline } from './render-options.js';

export interface LookOptions {
  /** In seconds of the timeline; without them, where its events start ({@link defaultPositions}) */
  readonly at?: readonly number[];
  readonly width: number;
  readonly height: number;
  /** The uri of the timeline (default: the first) */
  readonly timeline?: string;
  readonly route?: string;
  readonly language?: string;
  readonly browser?: string;
  readonly type: 'png' | 'jpeg';
  readonly signal?: AbortSignal;
  readonly onWarning?: (text: string) => void;
}

export interface Picture {
  /** Where the timeline was, in seconds */
  readonly position: number;
  readonly image: Buffer;
  readonly findings: readonly LayoutFinding[];
}

export interface LookResult {
  readonly timeline: string;
  readonly pictures: readonly Picture[];
}

export const MAX_PICTURES = 6;
const JPEG_QUALITY = 80;
/** A raf timeline moves in ticks of 100 ms, a video to a frame */
const POSITION_TOLERANCE = 0.11;
/** The browser gets this long to show the page */
const SHOWN_LIMIT_MS = 30_000;

type Timeline = IEngineConfiguration['timelines'][number];

/** Where the events of the timeline start, at most {@link MAX_PICTURES}, spread evenly. */
export function defaultPositions(timeline: Pick<Timeline, 'timelineActions'>): number[] {
  const starts = [
    ...new Set([0, ...timeline.timelineActions.map(({ duration }) => duration.start)]),
  ].sort((a, b) => a - b);
  if (starts.length <= MAX_PICTURES) return starts;
  return Array.from(
    { length: MAX_PICTURES },
    (_, index) => starts[Math.round((index * (starts.length - 1)) / (MAX_PICTURES - 1))]!
  );
}

export async function lookAt(entry: string, options: LookOptions): Promise<LookResult> {
  const executable = findBrowser(options.browser);
  const stopIfAborted = () => {
    if (options.signal?.aborted) throw new RenderError('stopped');
  };
  const undo: (() => Promise<unknown>)[] = [];
  try {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'eligian-look-'));
    undo.push(() => fs.rm(directory, { recursive: true, force: true, maxRetries: 3 }));
    const bundle = await buildBundle(entry, directory);
    const { timeline, from } = orRefuse(chooseTimeline(bundle.config, options));
    const positions = options.at ?? (from === undefined ? defaultPositions(timeline) : [from]);
    const language =
      options.language === undefined
        ? undefined
        : orRefuse(chooseLanguage(bundle.config, options.language)).code;
    stopIfAborted();

    const site = await serveDirectory(directory);
    undo.push(site.close);
    const browser = await launchBrowser(executable);
    undo.push(browser.close);
    const page = await openPresentation(browser, site.url, options, {
      timeline: timeline.uri,
      language,
    });
    const check = createReporter(bundle, entry, options.onWarning);
    page.on('Runtime.consoleAPICalled', params => check.console(params));
    check.answer(await page.evaluate<StartAnswer>('__eligianRender.start()'));

    const capture = async (format: 'png' | 'jpeg') => {
      const { data } = await page.send<{ data: string }>('Page.captureScreenshot', {
        format,
        ...(format === 'jpeg' ? { quality: JPEG_QUALITY } : {}),
      });
      return Buffer.from(data, 'base64');
    };
    // After a navigation a browser can show the page before it a little longer
    await page.evaluate('__eligianRender.cover(true)');
    const limit = Date.now() + SHOWN_LIMIT_MS;
    while (!startsGreen(await capture('png'))) {
      stopIfAborted();
      if (Date.now() > limit) throw new RenderError('the browser does not show the presentation');
    }
    await page.evaluate('__eligianRender.cover(false)');

    const pictures: Picture[] = [];
    for (const wanted of positions) {
      stopIfAborted();
      const seen = await page.evaluate<LookAnswer>(`__eligianRender.look(${wanted})`);
      check.answer(seen);
      // The engine refuses a position outside the timeline and stays where it is
      if (Math.abs(seen.position - wanted) > POSITION_TOLERANCE) {
        options.onWarning?.(
          `the timeline "${timeline.uri}" does not go to ${wanted} s (it lasts ${timeline.duration} s): the picture shows ${seen.position} s`
        );
      }
      pictures.push({
        position: seen.position,
        image: await capture(options.type),
        findings: seen.findings,
      });
    }
    return { timeline: timeline.uri, pictures };
  } finally {
    for (const step of undo.reverse()) await step().catch(() => {});
  }
}

/**
 * Whether the first pixel of a PNG is the green of the test cover. In the first row every filter
 * leaves the first pixel as it is, so nothing has to be undone.
 */
export function startsGreen(png: Buffer): boolean {
  const data: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length; ) {
    const length = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') {
      data.push(png.subarray(at + 8, at + 8 + length));
    }
    at += length + 12;
  }
  const pixels = inflateSync(Buffer.concat(data));
  return pixels[1] === 0 && pixels[2] === 255 && pixels[3] === 0;
}
