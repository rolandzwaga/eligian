/**
 * What `eligian render`, `eligian look` and `eligian a11y` have in common: the program as a bundle
 * in a temporary directory, a server and a browser for it, and the page with the presentation.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect, Exit } from 'effect';
import { type BundleResult, createBundle } from '../bundler/index.js';
import { describeFailure, describeReport } from '../dev/dev-server.js';
import { parseRuntimeReport } from '../dev/runtime-reports.js';
import { serveFile } from '../serve-file.js';
import { type NamedTimeline, namedTimelines } from '../timeline-choice.js';
import { type Browser, BrowserError, launchBrowser, type Tab } from './browser.js';
import type { PageAnswer, PageOptions } from './page/render-page.js';
import { chooseLanguage } from './render-options.js';

/** What was asked cannot be done; the message is for the user */
export class RenderError extends Error {
  override readonly name = 'RenderError';
}

/** Whether `error` says something to the user: about the presentation, or about the browser */
export const isForUser = (error: unknown): error is Error =>
  error instanceof RenderError || error instanceof BrowserError;

/** What the commands have in common */
export interface SessionOptions {
  readonly width: number;
  readonly height: number;
  readonly language?: string;
  readonly signal?: AbortSignal;
  /** What may be wrong with the result; each text once */
  readonly onWarning?: (text: string) => void;
}

export interface Session {
  readonly bundle: BundleResult;
  /** Where the bundle is */
  readonly directory: string;
  readonly timelines: readonly NamedTimeline[];
  readonly check: Reporter;
  readonly stopIfAborted: () => void;
  /** Runs when the session ends, whatever happens; the last one first */
  readonly atEnd: (step: () => Promise<unknown>) => void;
  /** Serves the bundle and starts the browser. Apart, for what can be refused without one */
  readonly start: (executable: string) => Promise<Stage>;
}

export interface Stage {
  readonly browser: Browser;
  /** The address of the bundle */
  readonly url: string;
  /** A tab with the presentation, in the chosen language, that has not started yet */
  readonly open: (
    page: Omit<PageOptions, 'language'>,
    motion?: 'no-preference' | 'reduce'
  ) => Promise<Tab>;
}

/** Bundles `entry`, lets `use` work with it, and cleans up. */
export async function withSession<T>(
  entry: string,
  options: SessionOptions,
  use: (session: Session) => Promise<T>
): Promise<T> {
  const ends: (() => Promise<unknown>)[] = [];
  const atEnd = (step: () => Promise<unknown>) => void ends.push(step);
  const stopIfAborted = () => {
    if (options.signal?.aborted) throw new RenderError('stopped');
  };
  try {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'eligian-page-'));
    atEnd(() => fs.rm(directory, { recursive: true, force: true, maxRetries: 3 }));
    const bundle = await buildBundle(entry, directory);
    const language =
      options.language === undefined
        ? undefined
        : orRefuse(chooseLanguage(bundle.config, options.language)).code;
    stopIfAborted();
    const check = createReporter(bundle, entry, options.onWarning);
    return await use({
      bundle,
      directory,
      timelines: namedTimelines(bundle.config, bundle.map),
      check,
      stopIfAborted,
      atEnd,
      start: async executable => {
        const site = await serveDirectory(directory);
        atEnd(site.close);
        const browser = await launchBrowser(executable);
        atEnd(browser.close);
        return {
          browser,
          url: site.url,
          open: (page, motion) =>
            openPresentation(browser, site.url, options, { ...page, language }, check, motion),
        };
      },
    });
  } finally {
    for (const step of ends.reverse()) await step().catch(() => {});
  }
}

/** The browser gets this long to show the page */
const SHOWN_LIMIT_MS = 30_000;

/**
 * Waits until a picture of the page shows the page: after a navigation a browser can show the one
 * before it a little longer. `isCovered` looks for the colour of the test cover.
 */
export async function waitUntilShown(
  page: Tab,
  { stopIfAborted }: Pick<Session, 'stopIfAborted'>,
  isCovered: () => Promise<boolean>
): Promise<void> {
  await page.evaluate('__eligianRender.cover(true)');
  const limit = Date.now() + SHOWN_LIMIT_MS;
  while (!(await isCovered())) {
    stopIfAborted();
    if (Date.now() > limit) throw new RenderError('the browser does not show the presentation');
  }
  await page.evaluate('__eligianRender.cover(false)');
}

export const ENCODER_PATH = '/__eligian/encoder.html';

/** `dist/<name>`: beside the CLI's bundle, or from the sources when the tests run. */
function pageScript(name: 'render-page.js' | 'render-encoder.js'): string {
  const bundled = path.basename(new URL(import.meta.url).pathname) === 'cli.mjs';
  return readFileSync(
    new URL(bundled ? `./${name}` : `../../dist/${name}`, import.meta.url),
    'utf8'
  );
}

export function orRefuse<T extends object>(result: T | string): T {
  if (typeof result === 'string') throw new RenderError(result);
  return result;
}

async function buildBundle(entry: string, outputDir: string): Promise<BundleResult> {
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

async function openPresentation(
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

type Reporter = ReturnType<typeof createReporter>;

/** What the page reports: an error of the engine ends the render, the rest are warnings. */
function createReporter(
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
