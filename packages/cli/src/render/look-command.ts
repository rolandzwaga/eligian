/** `eligian look <input>`: the options, the files, and the exit code. */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import chalk from 'chalk';
import { BrowserError } from './browser.js';
import { lookAt, MAX_PICTURES } from './look.js';
import { RenderError } from './render.js';
import { parsePosition, parseSize } from './render-options.js';

const EXIT_FAILED = 1;
const EXIT_USAGE = 2;

const usage = (message: string) => {
  console.error(`Error: ${message}`);
  return EXIT_USAGE;
};

/** One line of `--format json`'s answer */
export interface LookReport {
  readonly timeline: string;
  readonly pictures: readonly {
    readonly position: number;
    readonly file: string;
    readonly findings: readonly {
      readonly selector: string;
      readonly problem: string;
      readonly detail: string;
    }[];
  }[];
  readonly warnings: readonly string[];
}

export async function runLook(input: string, options: Record<string, unknown>): Promise<number> {
  const size = parseSize(String(options.size));
  if (!size) {
    return usage(
      `--size must be <width>x<height>, both even and from 16 to 4096 (got "${options.size}")`
    );
  }
  const type = String(options.type);
  if (type !== 'png' && type !== 'jpeg') return usage(`--type must be png or jpeg (got "${type}")`);
  const format = String(options.format);
  if (format !== 'pretty' && format !== 'json') {
    return usage(`--format must be pretty or json (got "${format}")`);
  }
  let at: number[] | undefined;
  if (options.at !== undefined) {
    at = [];
    for (const text of String(options.at).split(',')) {
      const position = parsePosition(text.trim());
      if (position === undefined) {
        return usage(`--at must be positions in seconds, such as 0,2.5,8 (got "${options.at}")`);
      }
      at.push(position);
    }
    if (at.length > MAX_PICTURES) return usage(`--at takes at most ${MAX_PICTURES} positions`);
  }
  for (const other of ['timeline', 'at']) {
    if (options.route !== undefined && options[other] !== undefined) {
      return usage(`--route says where to look, so it does not go with --${other}`);
    }
  }
  const warnings: string[] = [];
  try {
    const { timeline, pictures } = await lookAt(input, {
      ...size,
      type,
      ...(at === undefined ? {} : { at }),
      timeline: options.timeline as string | undefined,
      route: options.route as string | undefined,
      language: options.language as string | undefined,
      browser: options.browser as string | undefined,
      onWarning: text => {
        warnings.push(text);
        if (format === 'pretty') console.error(chalk.yellow(`warning: ${text}`));
      },
    });
    const directory = path.resolve(String(options.output));
    await fs.mkdir(directory, { recursive: true });
    const name = `${path.parse(input).name}-${timeline}`.replace(/[^\w.-]+/g, '-');
    const report: LookReport['pictures'][number][] = [];
    for (const [index, { position, image, findings }] of pictures.entries()) {
      const file = path.join(
        directory,
        `${name}-${index + 1}-${Number(position.toFixed(2))}s.${type === 'png' ? 'png' : 'jpg'}`
      );
      await fs.writeFile(file, image);
      report.push({ position, file, findings });
      if (format === 'pretty') {
        console.log(`${chalk.green('✓')} ${path.relative(process.cwd(), file) || file}`);
        for (const { selector, problem, detail } of findings) {
          console.log(chalk.yellow(`  ${selector}: ${problem}, ${detail}`));
        }
      }
    }
    if (format === 'json') {
      console.log(JSON.stringify({ timeline, pictures: report, warnings } satisfies LookReport));
    }
    return 0;
  } catch (error) {
    if (!(error instanceof RenderError || error instanceof BrowserError)) throw error;
    console.error(chalk.red(error.message));
    return EXIT_FAILED;
  }
}
