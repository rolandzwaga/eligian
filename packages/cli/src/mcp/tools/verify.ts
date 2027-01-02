/**
 * `eligian_verify`: everything that has to hold before a presentation is done, in one call.
 *
 * It runs `eligian_check`, `eligian_fmt` (which writes, unless `write: false`) and `eligian_smoke`
 * (strict, with determinism and the scenario) by their own handlers, so its findings are theirs, and
 * at the same time as the last one `eligian a11y` (verify-accessibility.ts). An error in the check ends it there: such a program cannot be played. The
 * steps' snapshots are left out of the answer; `eligian_smoke` has them.
 *
 * It exists because agents take a clean check for the end: in the eval of 2026-11-21, 6 of 42 runs
 * never played the program.
 *
 * `Tool` is `@stability unstable`; the server is built on it (roadmap §2, decision 1: `effect` is
 * pinned exactly).
 */
// @effect-diagnostics unstableApiUsage:off
import * as fs from 'node:fs';
import * as path from 'node:path';
import { type ProgramScan, scanProgram } from '@eligian/shared-utils/program-scan';
import { Effect, Schema } from 'effect';
import { isEligianFile } from '../../check/files.js';
import { Assertion, Scenario, ScenarioStep } from '../../smoke/scenario.js';
import type { CompilerLock } from '../compiler-lock.js';
import { type McpDiagnostic, McpDiagnosticSchema } from '../diagnostics.js';
import type { ToolError } from '../errors.js';
import type { EffectAi } from '../paths.js';
import { readStoryboard } from '../storyboard.js';
import { defineTool, headerOf } from '../tool.js';
import * as check from './check.js';
import * as fmt from './fmt.js';
import * as smoke from './smoke.js';
import { accessibilityStep } from './verify-accessibility.js';

/** What every tool handler receives from the server, plus the smoke seams. */
export type ToolContext = check.ToolContext & Pick<smoke.ToolContext, 'smoke'>;

export const NAME = 'eligian_verify' as const;

export const KEYWORDS: readonly string[] = ['verify', 'done', 'eligian', 'smoke', 'format'];

export const DESCRIPTION =
  'Verify an Eligian presentation before you say it is done: check, format, smoke-play and ' +
  'determinism in one call. A clean `eligian_check` is not the end: it cannot see what happens ' +
  'when the program plays. The steps: `check` (as `eligian_check`: 0 errors and 0 warnings), ' +
  '`format` (writes the files; `write: false` only looks), `play` (every timeline on the real ' +
  'engine, a selector that matches nothing is an error, and each position reached by playing, by ' +
  'a seek and by a seek back must look the same), `accessibility` (the page in the installed ' +
  'Chrome or Edge at every beat: WCAG 2.2 AA, the Tab key, reduced motion, and what BRIEF.md ' +
  'asks for; `lookAt` is for you to judge) and `storyboard` (the beat rows of ' +
  'STORYBOARD.md name timelines that exist). With errors in the check the other steps are ' +
  'skipped. `silenced`: findings that a comment hides, which is no way to solve them. `problems` has every finding with its fix; correct them all in one edit, then call ' +
  'this again. `next` says what is still to do. Pass a `scenario` for every interaction ' +
  '(click, key, seek) with `assertions`, as for `eligian_smoke`; it applies to one program ' +
  "file. A long presentation: `timelines` for a part of it, or a longer `timeoutMs` (default 45000). Security: the program's extensions module " +
  'is user code; it runs only in the child process that plays the program.';

export const Parameters = Schema.Struct({
  paths: Schema.Array(Schema.String).check(Schema.isMinLength(1)),
  scenario: Schema.optionalKey(Schema.Union([Schema.Array(ScenarioStep), Scenario, Schema.String])),
  assertions: Schema.optionalKey(Schema.Array(Assertion)),
  timelines: Schema.optionalKey(Schema.Array(Schema.String)),
  write: Schema.optionalKey(Schema.Boolean),
  timeoutMs: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1000))),
});
type Params = typeof Parameters.Type;

const STEPS = ['check', 'format', 'play', 'accessibility', 'storyboard'] as const;

const Step = Schema.Struct({
  step: Schema.Literals(STEPS),
  result: Schema.Literals(['ok', 'failed', 'skipped']),
  summary: Schema.String,
});
type Step = typeof Step.Type;

export const Success = Schema.Struct({
  header: Schema.String,
  ok: Schema.Boolean,
  next: Schema.String,
  steps: Schema.Array(Step),
  problems: Schema.Array(McpDiagnosticSchema),
  /** As in `eligian_check`: what an `eligian-ignore` comment hides */
  silenced: Schema.optionalKey(Schema.Array(check.Silenced)),
  /** How many problems are not in `problems` */
  notShown: Schema.optionalKey(Schema.Int),
  /** What the accessibility rules cannot decide, such as a text over a picture */
  lookAt: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type VerifySuccess = typeof Success.Type;

/** One wrong beat can differ at many positions and in every element around it. */
const MAX_PROBLEMS = 20;
const MAX_LOOK_AT = 10;

export const summarizeArgs = (params: Params): Readonly<Record<string, unknown>> => ({
  paths: params.paths.length,
  write: params.write ?? true,
  scenario:
    params.scenario === undefined
      ? 'none'
      : typeof params.scenario === 'string'
        ? 'file'
        : 'inline',
  ...(params.assertions === undefined ? {} : { assertions: params.assertions.length }),
  ...(params.timelines === undefined ? {} : { timelines: params.timelines.length }),
});

/** The telemetry `result`: the steps that failed, and the codes as `eligian_check` counts them. */
export const summarizeResult = (success: VerifySuccess): Readonly<Record<string, unknown>> => ({
  failed: success.steps.filter(step => step.result === 'failed').map(step => step.step),
  ...check.summarizeResult({ diagnostics: success.problems }),
});

export const makeTool = (ai: EffectAi) =>
  defineTool(ai, NAME, {
    description: DESCRIPTION,
    parameters: Parameters,
    success: Success,
  })
    .annotate(ai.Tool.Destructive, false)
    .annotate(ai.Tool.Idempotent, true);

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

interface ScannedProgram {
  readonly file: string;
  readonly scan: ProgramScan;
}

const readIfThere = (file: string): string | undefined => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
};

const scanFile = (file: string): ProgramScan => scanProgram(readIfThere(file) ?? '');

/**
 * The beat rows of the STORYBOARD.md beside each program, against the timelines of every program
 * there: they share it, also the ones that are not verified now.
 */
function storyboardStep(programs: readonly ScannedProgram[]): Step {
  const mismatches: string[] = [];
  const directories = [...new Set(programs.map(({ file }) => path.dirname(file)))];
  let found = 0;
  for (const directory of directories) {
    const text = readIfThere(path.join(directory, 'STORYBOARD.md'));
    if (text === undefined) continue;
    found += 1;
    const { beats, ignoredRows } = readStoryboard(text);
    const names = new Set(
      fs
        .readdirSync(directory)
        .filter(isEligianFile)
        .flatMap(name => scanFile(path.join(directory, name)).timelines)
    );
    const unknown = [...new Set(beats.map(beat => beat.timeline))].filter(name => !names.has(name));
    if (unknown.length > 0) {
      mismatches.push(
        `STORYBOARD.md has beats for ${unknown.map(name => `"${name}"`).join(', ')}, and the program has no such timeline`
      );
    }
    if (ignoredRows > 0) {
      mismatches.push(`${plural(ignoredRows, 'table row')} with a wrong number of cells`);
    }
  }
  if (found === 0) return { step: 'storyboard', result: 'skipped', summary: 'no STORYBOARD.md' };
  return mismatches.length === 0
    ? { step: 'storyboard', result: 'ok', summary: 'every beat row names a timeline' }
    : { step: 'storyboard', result: 'failed', summary: mismatches.join('; ') };
}

/** As the default of `eligian_smoke`, which runs at the same time */
const ACCESSIBILITY_TIMEOUT_MS = 45_000;

const skipped = (step: Step['step'], summary: string): Step => ({
  step,
  result: 'skipped',
  summary,
});

function nextOf(steps: readonly Step[], untested: boolean, toLookAt: boolean): string {
  const failed = steps.filter(step => step.result === 'failed').map(step => step.step);
  if (failed.length > 0) {
    const skippedToo = steps.some(step => step.result === 'skipped' && step.step === 'play');
    return `Not done: ${failed.join(', ')} failed. Correct everything in one edit, then call eligian_verify again${skippedToo ? '; the program has not been played yet' : ''}.`;
  }
  const page = steps.find(step => step.step === 'accessibility')?.result;
  const look = toLookAt
    ? ' Judge what `lookAt` names in those pictures: the accessibility rules cannot.'
    : page === 'skipped'
      ? ' The accessibility of the page was not checked: tell the user, with the reason in its step.'
      : '';
  const byHand =
    page === 'ok'
      ? ' Then ask the user to try it with the keyboard alone and with a screen reader: no check can say how that is.'
      : '';
  return untested
    ? 'The program has interactions and no scenario was given, so no click or key has been tried. Call eligian_verify again with a scenario that uses each of them, and assertions for what it should show.'
    : `Every step passed. Compare STORYBOARD.md with what you built, and look at each view once with eligian_look.${look}${byHand}`;
}

/** What `check` says of an operation, `smoke` finds again when it plays it: by the code of `smoke` */
const KNOWN_BEFORE: Readonly<Record<string, string>> = {
  'smoke-selector-miss': 'selector_not_in_layout',
  'smoke-no-value': 'global-data-not-set',
  'smoke-event-not-heard': 'event-not-heard',
};
const notSaidTwice = (
  played: readonly McpDiagnostic[],
  checked: readonly McpDiagnostic[]
): readonly McpDiagnostic[] =>
  played.filter(
    ({ code, file, line }) =>
      !checked.some(
        other => other.code === KNOWN_BEFORE[code] && other.file === file && other.line === line
      )
  );

export const handle = (
  params: Params,
  context: ToolContext
): Effect.Effect<VerifySuccess, ToolError, CompilerLock> =>
  Effect.gen(function* () {
    const { paths } = params;
    const checked = yield* check.handle({ paths }, context);
    const errors = checked.files.reduce((sum, file) => sum + file.errors, 0);
    const steps: Step[] = [
      { step: 'check', result: checked.ok ? 'ok' : 'failed', summary: checked.summary },
    ];
    const problems = [...checked.diagnostics];
    let lookAt: readonly string[] = [];
    // The check also has the stylesheets in which it found something
    const programs = checked.files
      .filter(({ file }) => isEligianFile(file))
      .map(({ file }) => ({ file, scan: scanFile(file) }))
      .filter(({ scan }) => !scan.library);

    if (errors > 0) {
      const why = 'the check has errors';
      steps.push(skipped('format', why), skipped('play', why), skipped('accessibility', why));
    } else {
      const write = params.write ?? true;
      const formatted = yield* fmt.handle({ paths, write }, context);
      const left = formatted.files.filter(file => !file.formatted && !write);
      steps.push({
        step: 'format',
        result: left.length === 0 ? 'ok' : 'failed',
        summary:
          left.length > 0
            ? `not formatted: ${left.map(file => path.basename(file.file)).join(', ')}`
            : formatted.written.length > 0
              ? `formatted ${formatted.written.map(file => path.basename(file)).join(', ')}`
              : 'nothing to change',
      });
      if (programs.length === 0) {
        const why = 'only libraries: verify a program that imports them';
        steps.push(skipped('play', why), skipped('accessibility', why));
      } else {
        const play = smoke.handle(
          {
            paths,
            strict: true,
            determinism: true,
            ...(params.scenario === undefined ? {} : { scenario: params.scenario }),
            ...(params.assertions === undefined ? {} : { assertions: params.assertions }),
            ...(params.timelines === undefined ? {} : { timelines: params.timelines }),
            ...(params.timeoutMs === undefined ? {} : { timeoutMs: params.timeoutMs }),
          },
          context
        );
        const look = accessibilityStep(
          programs.map(({ file }) => file),
          {
            ...(params.timelines === undefined ? {} : { timelines: params.timelines }),
            timeoutMs: params.timeoutMs ?? ACCESSIBILITY_TIMEOUT_MS,
            checked: new Set(checked.diagnostics.map(({ code }) => code)),
          },
          context
        );
        const [played, accessible] = yield* Effect.all([play, look], { concurrency: 2 });
        problems.push(
          ...notSaidTwice(played.problems, checked.diagnostics),
          ...accessible.problems
        );
        lookAt = accessible.lookAt;
        const timelines = played.files.reduce((sum, file) => sum + file.timelines.length, 0);
        const wrong = played.problems.filter(problem => problem.severity === 'error').length;
        steps.push({
          step: 'play',
          result: played.ok ? 'ok' : 'failed',
          summary: [
            `${plural(timelines, 'timeline')} played`,
            ...(params.scenario === undefined
              ? []
              : [`a scenario of ${plural(played.steps.length, 'step')}`]),
            plural(wrong, 'error'),
            ...(played.partial
              ? ['stopped before the end: raise timeoutMs, or pass timelines']
              : []),
          ].join(', '),
        });
        steps.push({
          step: 'accessibility',
          result: accessible.result,
          summary: accessible.summary,
        });
      }
    }
    steps.push(storyboardStep(programs));

    const untested =
      params.scenario === undefined && programs.some(({ scan }) => scan.interactions);
    const ok = steps.every(step => step.result !== 'failed');
    return {
      header: headerOf(
        context,
        NAME,
        checked.files.length === 1 && checked.files[0] ? checked.files[0].file : checked.root
      ),
      ok,
      next:
        nextOf(steps, untested, lookAt.length > 0) + (checked.silenced ? check.SILENCED_NEXT : ''),
      steps,
      problems: problems.slice(0, MAX_PROBLEMS),
      ...(checked.silenced ? { silenced: checked.silenced } : {}),
      ...(lookAt.length > 0 ? { lookAt: lookAt.slice(0, MAX_LOOK_AT) } : {}),
      ...(problems.length > MAX_PROBLEMS ? { notShown: problems.length - MAX_PROBLEMS } : {}),
    };
  });
