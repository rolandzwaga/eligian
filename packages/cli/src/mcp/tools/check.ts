/**
 * Spec 058 Phase 1 (FR-015, FR-017, FR-023, SC-006; plan C9): `eligian_check`, the check as an
 * MCP tool.
 *
 * Paths and globs resolve under the project root (`resolveInputPatterns`); `checkPaths` (the
 * check `eligian check` runs: every diagnostic, then Eligius' lint, the review pass, the CSS
 * check and the accessibility check over each program without errors) runs under the compiler lock, since it uses the shared Langium
 * services. Each finding becomes an `McpDiagnostic` carrying its suggestions or quick fix, the
 * source lines of its range and its overlay (`toMcpDiagnostics`). The defaults are stricter than
 * the CLI's: lint and review on, layout ids checked, no warnings allowed.
 *
 * `Tool` is `@stability unstable`; the server is built on it (roadmap §2, decision 1: `effect` is
 * pinned exactly).
 */
// @effect-diagnostics unstableApiUsage:off
import fs from 'node:fs';
import path from 'node:path';
import { Effect, Fiber, Schema } from 'effect';
import { checkPaths } from '../../check/check-command.js';
import { projectOf } from '../../check/files.js';
import { summarize } from '../../check/reporters.js';
import { checkPrograms, type GateContext } from '../brief/gate.js';
import { CompilerLock } from '../compiler-lock.js';
import { McpDiagnosticSchema, toMcpDiagnostics } from '../diagnostics.js';
import { type ToolError, toToolError } from '../errors.js';
import { loadKnowledge } from '../knowledge/load.js';
import { type EffectAi, projectRoot, resolveInputPatterns } from '../paths.js';
import { defineTool, headerOf } from '../tool.js';
import type { LatestLookup, UpdateNotice } from '../versions.js';

/** What every tool handler receives from the server (plan C9). */
export interface ToolContext {
  readonly ai: EffectAi;
  readonly cwd: string;
  readonly docsRoot: URL | string;
  readonly versions: { readonly compiler: string; readonly eligius: string };
  readonly requestId: string;
  /** Spec 059 Phase 2 (FR-010, FR-014): the brief gate's record, key and telemetry note. */
  readonly gate: GateContext;
  /** The newest `eligian` on npm; without it that version is unknown */
  readonly latest?: LatestLookup;
  /** The package directory this server runs from */
  readonly serverDir?: string;
  /** What `eligian_check` says about an old version, once per server */
  readonly updateNotice?: UpdateNotice;
}

export const NAME = 'eligian_check' as const;

export const DESCRIPTION =
  'Check Eligian (.eligian) files: every diagnostic of the compiler, Eligius lint, the review ' +
  'pass (controllers and classes never removed), the CSS of the program, its accessibility ' +
  '(`a11y-*`), what nothing uses (`unused-*`) and what is written twice. Run it after EVERY edit ' +
  'until it reports 0 errors and 0 warnings (`ok: true`). Each diagnostic carries its fix: ' +
  '`suggestions`, a `quickFix` (replace the 1-based range with `newText`), the source `excerpt`, ' +
  'and the cause + fix text of its `docs` overlay (once per code). Correct the cause; `silenced` ' +
  'lists what an `eligian-ignore` comment hides, which solves nothing. `paths` takes files, ' +
  'directories and globs under the project root. The defaults are stricter than the CLI, leave them: ' +
  '`lint: true`, `review: true`, `maxWarnings: 0`. `selectorNotInLayout` no longer does anything. ' +
  '`next`: what to do now. `update`: a newer eligian; tell the user.';

export const KEYWORDS: readonly string[] = ['check', 'css', 'diagnostic', 'eligian', 'lint'];

export const Parameters = Schema.Struct({
  paths: Schema.Array(Schema.String).check(Schema.isMinLength(1)),
  /** Without effect since spec 071; kept for one version */
  selectorNotInLayout: Schema.optionalKey(Schema.Literals(['off', 'ids', 'all'])),
  lint: Schema.optionalKey(Schema.Boolean),
  review: Schema.optionalKey(Schema.Boolean),
  maxWarnings: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
});

const CheckedFile = Schema.Struct({
  file: Schema.String,
  errors: Schema.Int,
  warnings: Schema.Int,
});

/** A finding that an `eligian-ignore` comment hides (spec 072, D18) */
export const Silenced = Schema.Struct({
  file: Schema.String,
  line: Schema.Int,
  severity: Schema.Literals(['error', 'warning', 'info', 'hint']),
  code: Schema.String,
  message: Schema.String,
  /** What its author writes after `--` */
  reason: Schema.optionalKey(Schema.String),
});

/** What to say about silenced findings: an agent that hides one has not solved it. */
export const SILENCED_NEXT =
  ' `silenced` has findings that a comment hides. If you wrote that comment as a way around a finding: remove it and correct the cause. Otherwise tell the user what is silenced and why.';

export const Success = Schema.Struct({
  header: Schema.String,
  ok: Schema.Boolean,
  root: Schema.String,
  files: Schema.Array(CheckedFile),
  diagnostics: Schema.Array(McpDiagnosticSchema),
  silenced: Schema.optionalKey(Schema.Array(Silenced)),
  summary: Schema.String,
  /** What to do now: a clean check is not the end */
  next: Schema.String,
  /** A newer `eligian` is available: once per server (`versions.ts`) */
  update: Schema.optionalKey(Schema.String),
});

/** The options with the tool's defaults applied (FR-023). */
const optionsOf = (params: typeof Parameters.Type) => ({
  lint: params.lint ?? true,
  review: params.review ?? true,
  maxWarnings: params.maxWarnings ?? 0,
});

export const summarizeArgs = (
  params: typeof Parameters.Type
): Readonly<Record<string, unknown>> => ({ paths: params.paths.length, ...optionsOf(params) });

export type CheckSuccess = typeof Success.Type;

/**
 * Phase 3 (FR-007; plan C2): the telemetry `result` of a check, each distinct diagnostic code
 * with its count; a diagnostic without a code is counted under its source.
 */
export const summarizeResult = (
  success: Pick<CheckSuccess, 'diagnostics'>
): Readonly<Record<string, unknown>> => {
  const codes: Record<string, number> = {};
  for (const d of success.diagnostics) {
    const key = d.code === '' ? d.source : d.code;
    codes[key] = (codes[key] ?? 0) + 1;
  }
  return { codes };
};

export const makeTool = (ai: EffectAi) =>
  defineTool(ai, NAME, {
    description: DESCRIPTION,
    parameters: Parameters,
    success: Success,
  })
    .annotate(ai.Tool.Meta, { 'anthropic/alwaysLoad': true })
    .annotate(ai.Tool.Readonly, true);

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * What follows on this result. Eligius lint and the review pass need a compiled program, so with
 * errors their findings are still to come: naming them now saves a round.
 */
function nextOf(
  { errors, warnings }: { readonly errors: number; readonly warnings: number },
  { paths }: typeof Parameters.Type,
  options: ReturnType<typeof optionsOf>
): string {
  if (errors > 0) {
    const later = options.review
      ? ' The review pass runs only on a program without errors. Correct in the same edit what it would report: a controller that on enter adds and on leave does not remove, and a range whose end block does not undo its start block.'
      : '';
    return `Correct every error in one edit, then check again.${later}`;
  }
  if (warnings > options.maxWarnings) return 'Correct every warning in one edit, then check again.';
  return `Not done yet: call eligian_verify(${JSON.stringify({ paths })}). It formats, plays every timeline and compares playing with seeking, which a check cannot do.`;
}

export const handle = (
  params: typeof Parameters.Type,
  context: ToolContext
): Effect.Effect<typeof Success.Type, ToolError, CompilerLock> =>
  Effect.gen(function* () {
    const options = optionsOf(params);
    const root = yield* projectRoot(context.ai, context.cwd);
    const files = yield* resolveInputPatterns(root, params.paths);
    // FR-014: the gate first, before the knowledge, the lock and any document.
    yield* checkPrograms(root, files, context.gate);
    const knowledge = yield* loadKnowledge(context.docsRoot);
    // Asked now, read at the end: npm answers while the files are checked
    const latest = yield* Effect.forkChild(
      Effect.promise(() => context.latest?.() ?? Promise.resolve(undefined))
    );
    const lock = yield* CompilerLock;
    const results = yield* lock.run(
      context.requestId,
      Effect.tryPromise({
        try: () =>
          checkPaths(files, {
            lint: options.lint,
            review: options.review,
            analysis: projectOf(params.paths, root.root),
          }),
        catch: toToolError('read'),
      })
    );
    const diagnostics = toMcpDiagnostics(results, knowledge.overlays, file =>
      fs.readFileSync(file, 'utf8')
    );
    const summary = summarize(results);
    const silenced = results.flatMap(({ file, silenced = [] }) =>
      silenced.map(({ column: _column, ...finding }) => ({ file, ...finding }))
    );
    const newest = yield* Fiber.join(latest);
    const update = yield* Effect.promise(
      () =>
        context.updateNotice?.({
          dir: path.dirname(files[0]),
          root: root.root,
          latest: newest,
        }) ?? Promise.resolve(undefined)
    );
    return {
      header: headerOf(context, NAME, files.length === 1 ? files[0] : root.root),
      ok: summary.errors === 0 && summary.warnings <= options.maxWarnings,
      root: root.root,
      files: results.map(result => ({
        file: result.file,
        errors: result.diagnostics.filter(d => d.severity === 'error').length,
        warnings: result.diagnostics.filter(d => d.severity === 'warning').length,
      })),
      diagnostics,
      ...(silenced.length > 0 ? { silenced } : {}),
      summary:
        `${plural(summary.files, 'file')}: ${plural(summary.errors, 'error')}, ` +
        `${plural(summary.warnings, 'warning')} (max ${options.maxWarnings})`,
      next: nextOf(summary, params, options) + (silenced.length > 0 ? SILENCED_NEXT : ''),
      ...(update === undefined ? {} : { update }),
    };
  });
