/**
 * `eligian_look`: pictures of a presentation, for an agent that can see.
 *
 * The other tools judge the program; none of them sees the page. This one takes pictures in the
 * installed Chrome or Edge at positions of one timeline, with what the page itself can tell about
 * its layout: an element outside the page, text that is cut off, an image that did not load.
 *
 * As `eligian_smoke` does, it runs its own `bin/cli.js` (`look … --format json`) in a child
 * process, so neither the program nor the browser runs in the server. The child writes everything,
 * the browser's profile too, in one temp directory, which is removed on every path: a child that is
 * stopped has no time to clean up.
 *
 * The pictures are image blocks of the answer (`contentOf`); a tool with a content mapper has no
 * `structuredContent`, so the rest is the first text block, as JSON.
 *
 * `Tool` is `@stability unstable`; the server is built on it (roadmap §2, decision 1: `effect` is
 * pinned exactly).
 */
// @effect-diagnostics unstableApiUsage:off
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect, Schema } from 'effect';
import type { LookReport } from '../../render/look-command.js';
import { checkPrograms } from '../brief/gate.js';
import { type ToolError, ToolFailure, ToolIoError, toToolError } from '../errors.js';
import { type EffectAi, projectRoot, resolveInputPath } from '../paths.js';
import { defaultCliPath, killAndWait, type ToolContext } from './smoke.js';

export type { ToolContext } from './smoke.js';

export const NAME = 'eligian_look' as const;

export const KEYWORDS: readonly string[] = ['look', 'screenshot', 'picture', 'eligian', 'layout'];

/** As `MAX_PICTURES` of `render/look.ts`, which loads the bundler (a spec compares them) */
export const MAX_POSITIONS = 6;
const DEFAULT_TIMEOUT_MS = 60_000;

export const DESCRIPTION =
  'Look at an Eligian presentation: a screenshot (picture) of its layout at positions of one ' +
  'timeline, in the installed Chrome or Edge. ' +
  'The other tools judge the program, not the page: text over text, a view that is empty, a ' +
  `colour nobody can read are only seen here. \`at\` is up to ${MAX_POSITIONS} positions in ` +
  'seconds (default: where the events of the timeline start, spread evenly); `timeline` is a ' +
  'timeline name (default: the first), or `route` the name of a route instead of both. Each ' +
  'position is reached by a seek, with the presentation paused, so this shows no interaction: ' +
  '`eligian_smoke` has scenarios for those. `width` and `height` are the page (default ' +
  '1280 x 720; try 390 x 844 for a phone). `findings` name an element outside the page, text ' +
  'that is cut off and an image that did not load. Takes about 10 s. Call it once ' +
  '`eligian_verify` passes, once per view, and compare the pictures with STORYBOARD.md. ' +
  "Security: the program and its extensions module run in the browser's page, not in the server.";

const Side = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(16),
  Schema.isLessThanOrEqualTo(4096),
  Schema.isMultipleOf(2)
);

export const Parameters = Schema.Struct({
  path: Schema.String,
  at: Schema.optionalKey(
    Schema.Array(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(MAX_POSITIONS)
    )
  ),
  timeline: Schema.optionalKey(Schema.String),
  route: Schema.optionalKey(Schema.String),
  language: Schema.optionalKey(Schema.String),
  width: Schema.optionalKey(Side),
  height: Schema.optionalKey(Side),
  timeoutMs: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1000))),
});
type Params = typeof Parameters.Type;

const Finding = Schema.Struct({
  selector: Schema.String,
  problem: Schema.String,
  detail: Schema.String,
});

export const Success = Schema.Struct({
  header: Schema.String,
  timeline: Schema.String,
  /** In the order of the image blocks */
  pictures: Schema.Array(
    Schema.Struct({
      position: Schema.Finite,
      findings: Schema.Array(Finding),
      image: Schema.Uint8ArrayFromBase64,
    })
  ),
  warnings: Schema.Array(Schema.String),
});
export type LookSuccess = typeof Success.Type;

export const summarizeArgs = (params: Params): Readonly<Record<string, unknown>> => ({
  ...(params.at === undefined ? {} : { at: params.at.length }),
  ...(params.timeline === undefined ? {} : { timeline: true }),
  ...(params.route === undefined ? {} : { route: true }),
  ...(params.width === undefined && params.height === undefined ? {} : { size: true }),
});

export const summarizeResult = (success: LookSuccess): Readonly<Record<string, unknown>> => ({
  pictures: success.pictures.length,
  findings: success.pictures.reduce((sum, { findings }) => sum + findings.length, 0),
});

export const makeTool = (ai: EffectAi) =>
  ai.Tool.make(NAME, {
    description: DESCRIPTION,
    parameters: Parameters,
    success: Success,
    failure: ToolFailure,
  }).annotate(ai.Tool.Readonly, true);

/** The answer as MCP blocks: what there is to read, then the pictures in the same order. */
export const contentOf = ({ pictures, ...rest }: LookSuccess) => [
  {
    type: 'text' as const,
    text: JSON.stringify({
      ...rest,
      pictures: pictures.map(({ position, findings }) => ({ position, findings })),
    }),
  },
  ...pictures.map(({ image }) => ({
    type: 'image' as const,
    data: image,
    mimeType: 'image/jpeg',
  })),
];

const header = (context: ToolContext, resolvedPath: string): string =>
  `eligian ${context.versions.compiler} · eligius ${context.versions.eligius} · ${NAME} · ${resolvedPath}`;

interface Outcome {
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly stdout: string;
  readonly stderr: string;
}

/** `eligian <command>` as a child; interrupting the call stops it and waits until it is gone. */
export const spawnWithBrowser = (
  cliPath: string,
  args: readonly string[],
  cwd: string,
  temp: string,
  timeoutMs: number,
  onSpawn: ((pid: number) => void) | undefined
): Effect.Effect<Outcome, ToolError> =>
  Effect.callback<Outcome, ToolError>(resume => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
    });
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
      process.stderr.write(chunk.replace(/^(?=.)/gm, `${args[0]}: `));
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.once('error', error => {
      clearTimeout(timer);
      resume(Effect.fail(toToolError('read', cliPath)(error)));
    });
    child.once('close', exitCode => {
      clearTimeout(timer);
      resume(Effect.succeed({ exitCode, timedOut, stdout, stderr }));
    });
    if (child.pid !== undefined) onSpawn?.(child.pid);
    return Effect.promise(() => {
      clearTimeout(timer);
      return killAndWait(child);
    });
  });

export const makeTemp = (command: string): Effect.Effect<string, ToolError> =>
  Effect.tryPromise({
    try: () => fs.promises.mkdtemp(path.join(os.tmpdir(), `eligian-${command}-mcp-`)),
    catch: toToolError('write', os.tmpdir()),
  });

/** A browser that was stopped holds its files a moment longer. */
export const removeTemp = (directory: string): Effect.Effect<void> =>
  Effect.tryPromise({
    try: () =>
      fs.promises.rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }),
    catch: toToolError('write', directory),
  }).pipe(Effect.ignore);

const reportOf = (stdout: string): LookReport | undefined => {
  try {
    return JSON.parse(stdout) as LookReport;
  } catch {
    return undefined;
  }
};

export const handle = (
  params: Params,
  context: ToolContext
): Effect.Effect<LookSuccess, ToolError> =>
  Effect.gen(function* () {
    const root = yield* projectRoot(context.ai, context.cwd);
    const file = yield* resolveInputPath(root, params.path);
    yield* checkPrograms(root, [file], context.gate);
    const failed = (message: string) => new ToolIoError({ message, path: file });
    if (params.route !== undefined && (params.at ?? params.timeline) !== undefined) {
      return yield* failed('route says where to look, so it does not go with timeline or at');
    }
    const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const look = (temp: string) =>
      Effect.gen(function* () {
        const outcome = yield* spawnWithBrowser(
          context.smoke?.cliPath ?? defaultCliPath(),
          [
            'look',
            file,
            '--type=jpeg',
            '--format=json',
            `--output=${temp}`,
            `--size=${params.width ?? 1280}x${params.height ?? 720}`,
            ...(params.at === undefined ? [] : [`--at=${params.at.join(',')}`]),
            ...(params.timeline === undefined ? [] : [`--timeline=${params.timeline}`]),
            ...(params.route === undefined ? [] : [`--route=${params.route}`]),
            ...(params.language === undefined ? [] : [`--language=${params.language}`]),
          ],
          root.root,
          temp,
          timeoutMs,
          context.smoke?.onSpawn
        );
        if (outcome.timedOut) {
          return yield* failed(
            `eligian_look stopped after ${timeoutMs} ms without pictures: ask for fewer positions, or raise timeoutMs`
          );
        }
        const report = outcome.exitCode === 0 ? reportOf(outcome.stdout) : undefined;
        if (report === undefined) {
          return yield* failed(
            outcome.stderr.trim() || `eligian look exited ${outcome.exitCode} without an answer`
          );
        }
        const pictures = yield* Effect.forEach(
          report.pictures,
          ({ position, findings, file: picture }) =>
            Effect.tryPromise({
              try: () => fs.promises.readFile(picture),
              catch: toToolError('read', picture),
            }).pipe(Effect.map(image => ({ position, findings, image: new Uint8Array(image) })))
        );
        return {
          header: header(context, file),
          timeline: report.timeline,
          pictures,
          warnings: report.warnings,
        };
      });
    return yield* Effect.acquireUseRelease(makeTemp('look'), look, removeTemp);
  });
