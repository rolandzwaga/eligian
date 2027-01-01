/**
 * A presentation as an MP4 file (spec 063).
 *
 * The program is bundled as for `--bundle` and opened in a browser without a window. The time of the
 * page stands still (`page/clock.ts`); for every frame it is moved along by one frame, and the page
 * is captured. So the video is right however slow the computer is. A second tab encodes the pictures
 * (`page/encoder.ts`), and the parts of the file are written here.
 */
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { IEngineConfiguration } from 'eligius';
import { contentType } from '../serve-file.js';
import { type Browser, findBrowser } from './browser.js';
import type { EncoderAnswer, VideoShape } from './page/encoder.js';
import type { SoundClip } from './page/media.js';
import type { PageAnswer, StartAnswer } from './page/render-page.js';
import { partialFile } from './partial-file.js';
import { chooseTimeline, controlsOf, frameRange, whyNotRendered } from './render-options.js';
import {
  ENCODER_PATH,
  orRefuse,
  RenderError,
  type SessionOptions,
  waitUntilShown,
  withSession,
} from './session.js';

export interface RenderOptions extends SessionOptions {
  readonly output: string;
  readonly fps: number;
  /** In seconds of the timeline */
  readonly from?: number;
  readonly to?: number;
  /** The uri of the timeline (default: the first) */
  readonly timeline?: string;
  /** The video starts at this route */
  readonly route?: string;
  /** Default true */
  readonly sound?: boolean;
  /** Leaves the player controls in the picture */
  readonly keepControls?: boolean;
  /** A selector of what else is not in the picture */
  readonly hide?: string;
  readonly browser?: string;
  readonly force?: boolean;
  readonly onProgress?: (done: number, frames: number) => void;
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

export async function renderVideo(entry: string, options: RenderOptions): Promise<RenderResult> {
  const output = path.resolve(options.output);
  if (!options.force && existsSync(output)) {
    throw new RenderError(`${options.output} exists. Use --force to replace it`);
  }
  const executable = findBrowser(options.browser);
  return withSession(entry, options, async session => {
    const { bundle, directory, timelines, check, stopIfAborted } = session;
    const { config } = bundle;
    const chosen = orRefuse(chooseTimeline(config, timelines, options));
    const { timeline, from = options.from } = chosen;
    const refused = whyNotRendered(chosen, timelines);
    if (refused) throw new RenderError(refused);
    const { width, height, fps } = options;
    const framesOf = (duration: number) => orRefuse(frameRange(duration, fps, from, options.to));
    // Before the browser starts; the length of a video or a recording is known only in the page
    if (timeline.type !== 'mediaplayer') framesOf(timeline.duration);
    const { browser, url, open } = await session.start(executable);

    // Beside the video, so that the rename stays on one disk
    const partial = partialFile(output);
    await fs.mkdir(path.dirname(output), { recursive: true });
    const file = await fs.open(partial, 'w');
    session.atEnd(async () => {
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

    const page = await open({
      timeline: chosen.index,
      controls: options.keepControls ? undefined : controlsOf(config),
      hidden: options.hide,
    });
    const started = await page.evaluate<StartAnswer>('__eligianRender.start()');
    check.answer(started);
    const range = framesOf(lengthOf(timeline, started));
    const frames = range.end - range.first;
    const sources =
      options.sound === false
        ? undefined
        : [...started.sources, ...(await mediaFiles(directory)).map(file => `${url}/${file}`)];
    const encoder = await openEncoder(browser, url, { width, height, fps, frames, sources });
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
    await waitUntilShown(page, session, async () => encoder.isCovered(await capture()));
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
  });
}

/** The videos and recordings in the bundle: the page may play one later */
async function mediaFiles(directory: string): Promise<string[]> {
  const files = await fs.readdir(directory, { recursive: true });
  return files
    .filter(file => /^(audio|video)\//.test(contentType(file)))
    .map(file => encodeURI(file.split(path.sep).join('/')));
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
