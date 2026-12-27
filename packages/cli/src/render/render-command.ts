/** `eligian render <input>`: the options, the progress on stderr, and the exit code. */
import * as path from 'node:path';
import chalk from 'chalk';
import { BrowserError } from './browser.js';
import { RenderError, renderVideo } from './render.js';
import { parseFps, parsePosition, parseSize } from './render-options.js';

const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
/** 128 + SIGINT */
const EXIT_STOPPED = 130;

const usage = (message: string) => {
  console.error(`Error: ${message}`);
  return EXIT_USAGE;
};

export async function runRender(input: string, options: Record<string, unknown>): Promise<number> {
  const size = parseSize(String(options.size));
  if (!size) {
    return usage(
      `--size must be <width>x<height>, both even and from 16 to 4096 (got "${options.size}")`
    );
  }
  const fps = parseFps(String(options.fps));
  if (fps === undefined) {
    return usage(`--fps must be a whole number from 1 to 120 (got "${options.fps}")`);
  }
  const range: { from?: number; to?: number } = {};
  for (const name of ['from', 'to'] as const) {
    if (options[name] === undefined) continue;
    range[name] = parsePosition(String(options[name]));
    if (range[name] === undefined) {
      return usage(`--${name} must be a position in seconds (got "${options[name]}")`);
    }
  }
  for (const other of ['timeline', 'from']) {
    if (options.route !== undefined && options[other] !== undefined) {
      return usage(`--route says where the video starts, so it does not go with --${other}`);
    }
  }
  const parsed = path.parse(input);
  const output = String(options.output ?? path.join(parsed.dir, `${parsed.name}.mp4`));
  if (path.extname(output).toLowerCase() !== '.mp4') {
    return usage(`the video is an MP4: --output must end with .mp4 (got "${output}")`);
  }

  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  const progress = options.quiet === true ? undefined : createProgress();
  const started = Date.now();
  try {
    const result = await renderVideo(input, {
      ...size,
      ...range,
      fps,
      output,
      browser: options.browser as string | undefined,
      force: options.force === true,
      timeline: options.timeline as string | undefined,
      route: options.route as string | undefined,
      language: options.language as string | undefined,
      sound: options.sound !== false,
      keepControls: options.keepControls === true,
      hide: options.hide as string | undefined,
      signal: controller.signal,
      onProgress: progress?.show,
      onWarning: text => {
        progress?.clear();
        console.error(chalk.yellow(`warning: ${text}`));
      },
    });
    progress?.clear();
    if (options.quiet !== true) {
      const megabytes = (result.bytes / 1e6).toFixed(1);
      const seconds = Math.round((Date.now() - started) / 1000);
      console.log(
        `${chalk.green('✓')} ${path.relative(process.cwd(), result.output) || result.output}: ` +
          `${Number(result.length.toFixed(2))}s, ${size.width}x${size.height}, ${fps} fps, ${megabytes} MB (made in ${seconds}s)`
      );
    }
    return 0;
  } catch (error) {
    progress?.clear();
    if (controller.signal.aborted) {
      console.error('stopped, no video written');
      return EXIT_STOPPED;
    }
    if (!(error instanceof RenderError || error instanceof BrowserError)) throw error;
    console.error(chalk.red(error.message));
    return EXIT_FAILED;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

/** One line that is written over in a terminal; a line per tenth in a log. */
function createProgress() {
  const { stderr } = process;
  const started = Date.now();
  let tenth = 0;
  return {
    show: (done: number, frames: number) => {
      const part = done / frames;
      const left = Math.ceil(((Date.now() - started) / 1000) * (1 / part - 1));
      const text = `rendering ${Math.floor(part * 100)}% (frame ${done} of ${frames}, about ${left}s left)`;
      if (stderr.isTTY) {
        stderr.write(`\r\x1b[K${text}`);
      } else if (Math.floor(part * 10) > tenth) {
        tenth = Math.floor(part * 10);
        stderr.write(`${text}\n`);
      }
    },
    clear: () => {
      if (stderr.isTTY) stderr.write('\r\x1b[K');
    },
  };
}
