/**
 * A presentation as an MP4 file (spec 063).
 *
 * The program is bundled as for `--bundle` and opened in a browser without a window. The time of the
 * page stands still (`page/clock.ts`); for every frame it is moved along by one frame, and the page
 * is captured. So the video is right however slow the computer is. A second tab encodes the pictures
 * (`page/encoder.ts`), and the parts of the file are written here.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect, Exit } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { type BundleResult, createBundle } from '../bundler/index.js';
import { describeFailure, describeReport } from '../dev/dev-server.js';
import { parseRuntimeReport } from '../dev/runtime-reports.js';
import { contentType, serveFile } from '../serve-file.js';
import { namedTimelines } from '../timeline-choice.js';
import { type Browser, BrowserError, findBrowser, launchBrowser, type Tab } from './browser.js';
import type { EncoderAnswer, VideoShape } from './page/encoder.js';
import type { SoundClip } from './page/media.js';
import type { PageAnswer, PageOptions, StartAnswer } from './page/render-page.js';
import { partialFile } from './partial-file.js';
import {
  chooseLanguage,
  chooseTimeline,
  controlsOf,
  frameRange,
  whyNotRendered,
} from './render-options.js';

/** The video could not be made; the message is for the user */
export class RenderError extends Error {
  override readonly name = 'RenderError';
}

/** Whether `error` says something to the user: about the presentation, or about the browser */
export const isForUser = (error: unknown): error is Error =>
  error instanceof RenderError || error instanceof BrowserError;

export interface RenderOptions {
  readonly output: string;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  /** In seconds of the timeline */
  readonly from?: number;
  readonly to?: number;
  /** The uri of the timeline (default: the first) */
  readonly timeline?: string;
  /** The video starts at this route */
  readonly route?: string;
  readonly language?: string;
  /** Default true */
  readonly sound?: boolean;
  /** Leaves the player controls in the picture */
  readonly keepControls?: boolean;
  /** A selector of what else is not in the picture */
  readonly hide?: string;
  readonly browser?: string;
  readonly force?: boolean;
  readonly signal?: AbortSignal;
  readonly onProgress?: (done: number, frames: number) => void;
  /** What may be wrong with the video; each text once */
  readonly onWarning?: (text: string) => void;
}

export interface RenderResult {
  readonly output: string;
  readonly frames: number;
  /** Of the video, in seconds */
  readonly length: number;
  readonly bytes: number;
}

/** The sound is made in stretches of this many seconds, so that a long video needs little memory */
const SOUND_STRETCH_S = 5;

/** The browser gets this long to show the page */
const SHOWN_LIMIT_MS = 30_000;

const ENCODER_PATH = '/__eligian/encoder.html';

/** `dist/<name>`: beside the CLI's bundle, or from the sources when the tests run. */
function pageScript(name: 'render-page.js' | 'render-encoder.js'): string {
  const bundled = path.basename(new URL(import.meta.url).pathname) === 'cli.mjs';
  return readFileSync(
    new URL(bundled ? `./${name}` : `../../dist/${name}`, import.meta.url),
    'utf8'
  );
}

export async function renderVideo(entry: string, options: RenderOptions): Promise<RenderResult> {
  const output = path.resolve(options.output);
  if (!options.force && existsSync(output)) {
    throw new RenderError(`${options.output} exists. Use --force to replace it`);
  }
  const executable = findBrowser(options.browser);
  const stopIfAborted = () => {
    if (options.signal?.aborted) throw new RenderError('stopped');
  };

  // Undone in reverse order, whatever happens
  const undo: (() => Promise<unknown>)[] = [];
  try {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'eligian-render-'));
    undo.push(() => fs.rm(directory, { recursive: true, force: true, maxRetries: 3 }));
    const bundle = await buildBundle(entry, directory);
    const { config } = bundle;
    const timelines = namedTimelines(config, bundle.map);
    const chosen = orRefuse(chooseTimeline(config, timelines, options));
    const { timeline, from = options.from } = chosen;
    const refused = whyNotRendered(chosen, timelines);
    if (refused) throw new RenderError(refused);
    const language =
      options.language === undefined
        ? undefined
        : orRefuse(chooseLanguage(config, options.language)).code;
    const { width, height, fps } = options;
    const framesOf = (duration: number) => orRefuse(frameRange(duration, fps, from, options.to));
    // Before the browser starts; the length of a video or a recording is known only in the page
    if (timeline.type !== 'mediaplayer') framesOf(timeline.duration);
    stopIfAborted();

    const site = await serveDirectory(directory);
    undo.push(site.close);
    const browser = await launchBrowser(executable);
    undo.push(browser.close);

    // Beside the video, so that the rename stays on one disk
    const partial = partialFile(output);
    await fs.mkdir(path.dirname(output), { recursive: true });
    const file = await fs.open(partial, 'w');
    undo.push(async () => {
      await file.close().catch(() => {});
      await fs.rm(partial, { force: true });
    });
    const write = async ({ parts, problems }: EncoderAnswer) => {
      for (const problem of problems) check.warn(problem);
      for (const { position, base64 } of parts) {
        const bytes = Buffer.from(base64, 'base64');
        await file.write(bytes, 0, bytes.length, position);
      }
    };

    const check = createReporter(bundle, entry, options.onWarning);
    const pageOptions = {
      timeline: chosen.index,
      language,
      controls: options.keepControls ? undefined : controlsOf(config),
      hidden: options.hide,
    };
    const page = await openPresentation(browser, site.url, options, pageOptions, check);

    const started = await page.evaluate<StartAnswer>('__eligianRender.start()');
    check.answer(started);
    const range = framesOf(lengthOf(timeline, started));
    const frames = range.end - range.first;
    const sources =
      options.sound === false
        ? undefined
        : [...started.sources, ...(await mediaFiles(directory)).map(file => `${site.url}/${file}`)];
    const encoder = await openEncoder(browser, site.url, { width, height, fps, frames, sources });
    await write(encoder.head);
    const zero = range.first / fps;
    /** The sound of the stretch of the video that ends with this many frames */
    const soundUntil = async (done: number, from: number) => {
      const clips = await page.evaluate<SoundClip[]>(
        `__eligianRender.sounds(${zero + from / fps}, ${zero + done / fps})`
      );
      return () =>
        encoder.addSound(
          from / fps,
          done / fps,
          clips.map(clip => shifted(clip, zero))
        );
    };
    const capture = async () => {
      const { data } = await page.send<{ data: string }>('Page.captureScreenshot', {
        format: 'png',
        optimizeForSpeed: true,
      });
      return data;
    };
    // After a navigation a browser can show the page before it a little longer
    await page.evaluate('__eligianRender.cover(true)');
    const limit = Date.now() + SHOWN_LIMIT_MS;
    while (!(await encoder.isCovered(await capture()))) {
      stopIfAborted();
      if (Date.now() > limit) throw new RenderError('the browser does not show the presentation');
    }
    await page.evaluate('__eligianRender.cover(false)');
    let heard = 0;
    // The encoder works on the previous frame while the page makes the next one
    let encoding: Promise<void> = Promise.resolve();
    for (let frame = 0; frame < range.end; frame++) {
      stopIfAborted();
      const time = (frame * 1000) / fps;
      check.answer(await page.evaluate<PageAnswer>(`__eligianRender.step(${time})`));
      // What came before the start of the video has to happen too: the state follows from it
      if (frame < range.first) continue;
      const data = await capture();
      await encoding;
      encoding = encoder.add(data).then(write);
      // Awaited in the next round; without this, an error in between would end the process
      encoding.catch(() => {});
      const done = frame - range.first + 1;
      if (sources && (done === frames || done - heard >= SOUND_STRETCH_S * fps)) {
        const addSound = await soundUntil(done, heard);
        heard = done;
        encoding = encoding.then(addSound).then(write);
        encoding.catch(() => {});
      }
      options.onProgress?.(done, frames);
    }
    await encoding;
    if (await page.evaluate<boolean>('__eligianRender.hidesNothing()')) {
      check.warn(`--hide: nothing in the presentation matches "${options.hide}"`);
    }
    await write(await encoder.finish());
    await file.close();
    const { size } = await fs.stat(partial);
    await fs.rename(partial, output);
    return { output, frames, length: frames / fps, bytes: size };
  } finally {
    for (const step of undo.reverse()) await step().catch(() => {});
  }
}

/** The videos and recordings in the bundle: the page may play one later */
async function mediaFiles(directory: string): Promise<string[]> {
  const files = await fs.readdir(directory, { recursive: true });
  return files
    .filter(file => /^(audio|video)\//.test(contentType(file)))
    .map(file => encodeURI(file.split(path.sep).join('/')));
}

export function orRefuse<T extends object>(result: T | string): T {
  if (typeof result === 'string') throw new RenderError(result);
  return result;
}

/** How long the timeline is; one that follows a video or a recording ends with it. */
function lengthOf(
  timeline: IEngineConfiguration['timelines'][number],
  started: StartAnswer
): number {
  if (timeline.type !== 'mediaplayer') return timeline.duration;
  const length = started.mediaLength;
  // JSON has no Infinity: the length of a live stream arrives as null
  if (typeof length === 'number' && length > 0) return length;
  throw new RenderError(`the length of what timeline "${timeline.uri}" plays is not known`);
}

/** A clip on the time of the video, which can start in the middle of the timeline */
function shifted(clip: SoundClip, seconds: number): SoundClip {
  return {
    ...clip,
    start: clip.start - seconds,
    end: clip.end === undefined ? undefined : clip.end - seconds,
    gains: clip.gains.map(([time, gain]) => [time - seconds, gain]),
  };
}

export async function buildBundle(entry: string, outputDir: string): Promise<BundleResult> {
  const exit = await Effect.runPromiseExit(
    createBundle(path.resolve(entry), { outputDir, force: true, messages: false })
  );
  if (Exit.isFailure(exit)) throw new RenderError(describeFailure(exit.cause));
  return exit.value;
}

/** The bundle and the encoder's page, for this computer only, on a free port. */
export async function serveDirectory(directory: string) {
  const encoderPage = `<!doctype html><title>encoder</title><script>${pageScript('render-encoder.js')}</script>`;
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname === ENCODER_PATH) {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(encoderPage);
      return;
    }
    let name: string;
    try {
      name = decodeURIComponent(pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const file = path.join(directory, name === '/' ? 'index.html' : name);
    if (path.relative(directory, file).startsWith('..')) {
      response.writeHead(403).end();
      return;
    }
    serveFile(file, request, response).catch(() => response.destroy());
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise<void>(resolve => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

async function openEncoder(browser: Browser, url: string, shape: VideoShape) {
  const tab = await browser.openTab();
  const loaded = tab.once('Page.loadEventFired');
  await tab.send('Page.navigate', { url: `${url}${ENCODER_PATH}` });
  await loaded;
  const call = <T = EncoderAnswer>(expression: string) =>
    tab.evaluate<T>(`__eligianEncoder.${expression}`).catch((error: unknown) => {
      const text = error instanceof Error ? error.message.split('\n')[0] : String(error);
      throw new RenderError(`the browser cannot encode the video: ${text}`);
    });
  const head = await call(`start(${JSON.stringify(shape)})`);
  return {
    /** The first parts of the file */
    head,
    isCovered: (base64: string) => call<boolean>(`isCovered("${base64}")`),
    add: (base64: string) => call(`add("${base64}")`),
    addSound: (from: number, to: number, clips: readonly SoundClip[]) =>
      call(`addSound(${from}, ${to}, ${JSON.stringify(clips)})`),
    finish: () => call('finish()'),
  };
}

export async function openPresentation(
  browser: Browser,
  url: string,
  { width, height }: { readonly width: number; readonly height: number },
  options: PageOptions,
  /** Hears the console of the page from its first script on */
  { console: onConsole }: Pick<ReturnType<typeof createReporter>, 'console'>,
  motion: 'no-preference' | 'reduce' = 'no-preference'
): Promise<Tab> {
  const tab = await browser.openTab();
  await tab.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  // The browser takes over the setting of the computer, and the video would lose its animations
  await tab.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: motion }],
  });
  tab.on('Runtime.consoleAPICalled', params => onConsole(params));
  await tab.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__eligianRenderOptions = ${JSON.stringify(options)};${pageScript('render-page.js')}`,
  });
  const ready = tab.once('Page.domContentEventFired');
  await tab.send('Page.navigate', { url: `${url}/` });
  await ready;
  return tab;
}

/** What the page reports: an error of the engine ends the render, the rest are warnings. */
export function createReporter(
  bundle: BundleResult,
  entry: string,
  onWarning: ((text: string) => void) | undefined
) {
  const build = { buildId: randomUUID(), map: bundle.map, config: bundle.config };
  const told = new Set<string>();
  const warn = (text: string) => {
    if (told.has(text)) return;
    told.add(text);
    onWarning?.(text);
  };
  return {
    warn,
    answer: ({ reports, notes, failure }: PageAnswer) => {
      const failed: string[] = [];
      for (const sent of reports) {
        const report = parseRuntimeReport({ ...sent, buildId: build.buildId });
        if (!report) continue;
        const { line } = describeReport(report, build, path.dirname(path.resolve(entry)));
        if (report.kind === 'engine-error') failed.push(line);
        else warn(line);
      }
      if (failed.length > 0) throw new RenderError([...new Set(failed)].join('\n'));
      if (failure !== undefined) throw new RenderError(failure);
      for (const note of notes) warn(note);
    },
    console: (params: unknown) => {
      const { type, args } = params as {
        type: string;
        args: readonly { value?: unknown; description?: string }[];
      };
      if (type !== 'error') return;
      warn(`console error: ${args.map(arg => arg.description ?? String(arg.value)).join(' ')}`);
    },
  };
}
