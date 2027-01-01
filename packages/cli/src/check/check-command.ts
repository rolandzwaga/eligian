/**
 * `eligian check <patterns...>`: report every diagnostic of the matched files.
 *
 * Exit codes: 0 when clean (warnings allowed up to --max-warnings),
 * 1 when there are errors or too many warnings, 2 for usage errors
 * (nothing matched, invalid options).
 *
 * With `lint`, every program without errors is also compiled and checked by
 * Eligius' configuration lint (see lint.ts); with `review`, by the review
 * pass (see review.ts); with `css`, its stylesheets are checked (see `@eligian/language/css-check`);
 * with `a11y`, its accessibility (`checkProgramAccessibility`). `checkPaths` is the check
 * `eligian_check` shares.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  type CheckDiagnostic,
  type CheckFileResult,
  checkFiles,
  checkProgramAccessibility,
  FINDING_KINDS,
  type FindingKind,
  findingKind,
  type SelectorNotInLayout,
} from '@eligian/language';
import { Effect } from 'effect';
import { compileFile } from '../compile-file.js';
import { expandPatterns, isEligianFile, isLibrary, isWholeProject, otherFile } from './files.js';
import { lintCompiled } from './lint.js';
import { CHECK_FORMATS, type CheckFormat, formatResults, summarize } from './reporters.js';
import { reviewConfig } from './review.js';

export { expandPatterns, isLibrary, otherFile } from './files.js';

export interface CheckOptions {
  readonly format: CheckFormat;
  /** Fail when there are more warnings than this. */
  readonly maxWarnings?: number;
  /** Count warnings as errors (same as --max-warnings 0). */
  readonly warningsAsErrors: boolean;
  readonly cwd: string;
  readonly version: string;
  /** Warn about selector names in the CSS but not in the layout HTML (default: off) */
  readonly selectorNotInLayout?: SelectorNotInLayout;
  /** Also run Eligius' configuration lint over the compiled programs */
  readonly lint?: boolean;
  /** Also run the review pass (controller balance, classes never removed) over them */
  readonly review?: boolean;
  /** Also check the stylesheets of the programs (default: on) */
  readonly css?: boolean;
  /** Also check the accessibility of the programs (default: on) */
  readonly a11y?: boolean;
  /** Also report what nothing uses (default: on) */
  readonly unused?: boolean;
  /** Only errors and findings of these kinds (default: everything) */
  readonly only?: readonly FindingKind[];
}

export interface CheckOutcome {
  /** Report text for stdout (empty for usage errors). */
  readonly output: string;
  /** Message for stderr, if any. */
  readonly error?: string;
  readonly exitCode: 0 | 1 | 2;
}

/** Parse --format; undefined when it is not a known format. */
export function parseCheckFormat(value: string): CheckFormat | undefined {
  return (CHECK_FORMATS as readonly string[]).includes(value) ? (value as CheckFormat) : undefined;
}

/** Parse --only: kinds with commas in between; null when one is not known. */
export function parseKinds(value: string): readonly FindingKind[] | null {
  const kinds = value.split(',').map(kind => kind.trim());
  const isKind = (kind: string): kind is FindingKind =>
    (FINDING_KINDS as readonly string[]).includes(kind);
  return kinds.every(isKind) ? kinds : null;
}

/** Parse --max-warnings: a non-negative whole number; undefined otherwise. */
export function parseMaxWarnings(value: string): number | undefined {
  return /^\d+$/.test(value.trim()) ? Number(value.trim()) : undefined;
}

export async function runCheck(
  patterns: readonly string[],
  options: CheckOptions
): Promise<CheckOutcome> {
  const other = otherFile(patterns, options.cwd);
  if (other) return { output: '', error: other, exitCode: 2 };
  const files = await expandPatterns(patterns, options.cwd);
  if (files.length === 0) {
    return {
      output: '',
      error: `No files matched: ${patterns.join(' ')}`,
      exitCode: 2,
    };
  }

  const checked = await checkPaths(files, {
    selectorNotInLayout: options.selectorNotInLayout,
    lint: options.lint ?? false,
    review: options.review ?? false,
    css: options.css,
    a11y: options.a11y,
    unused:
      options.unused === false
        ? undefined
        : isWholeProject(patterns, options.cwd)
          ? 'project'
          : 'file',
  });
  const results = options.only ? onlyKinds(checked, options.only) : checked;
  const summary = summarize(results);
  const output = formatResults(options.format, results, options.cwd, options.version);

  const maxWarnings = options.warningsAsErrors ? 0 : options.maxWarnings;
  const tooManyWarnings = maxWarnings !== undefined && summary.warnings > maxWarnings;
  const failed = summary.errors > 0 || tooManyWarnings;

  return {
    output,
    error:
      tooManyWarnings && summary.errors === 0
        ? `Too many warnings: ${summary.warnings} (maximum ${maxWarnings})`
        : undefined,
    exitCode: failed ? 1 : 0,
  };
}

/** The errors, and the findings of these kinds. A file that is not Eligian is there for its findings. */
const onlyKinds = (
  results: readonly CheckFileResult[],
  kinds: readonly FindingKind[]
): CheckFileResult[] =>
  results
    .map(({ file, diagnostics }) => ({
      file,
      diagnostics: diagnostics.filter(({ severity, code }) => {
        const kind = findingKind(code);
        return severity === 'error' || (kind !== undefined && kinds.includes(kind));
      }),
    }))
    .filter(({ file, diagnostics }) => isEligianFile(file) || diagnostics.length > 0);

/** The checks that need a compiled program. */
export interface CompiledChecks {
  /** Eligius' configuration lint (lint.ts) */
  readonly lint: boolean;
  /** The review pass (review.ts) */
  readonly review: boolean;
  /** The CSS check (`@eligian/language/css-check`), on by default */
  readonly css?: boolean;
  /** The accessibility check (`checkProgramAccessibility`), on by default */
  readonly a11y?: boolean;
}

/** checkFiles + withCompiledChecks: the check `eligian check` and `eligian_check` share. */
export async function checkPaths(
  files: readonly string[],
  options: {
    readonly selectorNotInLayout?: SelectorNotInLayout;
    /** Also report what nothing uses: of a whole project, or what a file can tell by itself */
    readonly unused?: 'file' | 'project';
  } & CompiledChecks
): Promise<CheckFileResult[]> {
  const checked = await Effect.runPromise(
    checkFiles(files, {
      selectorNotInLayout: options.selectorNotInLayout,
      unused: options.unused,
    })
  );
  return withCompiledChecks(checked, options);
}

/**
 * For every program without errors (libraries are checked through the
 * programs that import them): compile it once and add the Eligius lint
 * findings, the review warnings and those of its CSS and its accessibility. A finding in an imported
 * library or in a stylesheet goes to the result of that file, which is added when
 * it was not checked itself. A program that checks clean but does not compile gets a
 * `compile-failed` error.
 */
export async function withCompiledChecks(
  results: readonly CheckFileResult[],
  checks: CompiledChecks
): Promise<CheckFileResult[]> {
  const { css = true, a11y = true } = checks;
  if (!checks.lint && !checks.review && !css && !a11y) return [...results];
  // Loaded when it is needed: css-tree is large
  const { checkProgramCss } = css ? await import('@eligian/language/css-check') : {};
  const checkedCss = new Set<string>();
  const extra = new Map<string, CheckDiagnostic[]>();
  const add = (diagnostic: CheckDiagnostic) => {
    // Library locations come from document URIs (a lower-case drive on Windows)
    const owner =
      [...results.map(r => r.file), ...extra.keys()].find(
        file => path.relative(file, diagnostic.file) === ''
      ) ?? diagnostic.file;
    const own = extra.get(owner) ?? [];
    // Two programs with the same layout, library or stylesheet both find what is wrong in it
    const known = own.some(
      ({ code, line, column, message }) =>
        (code.startsWith('a11y-') ||
          (code.startsWith('asset-') && message === diagnostic.message)) &&
        code === diagnostic.code &&
        line === diagnostic.line &&
        column === diagnostic.column
    );
    if (!known) extra.set(owner, [...own, { ...diagnostic, file: owner }]);
  };
  for (const result of results) {
    if (!isEligianFile(result.file)) continue;
    if (result.diagnostics.some(d => d.severity === 'error')) continue;
    if (isLibrary(await fs.promises.readFile(result.file, 'utf-8'))) continue;
    try {
      const compiled = await compileFile(result.file);
      const found = [
        ...(checks.lint ? lintCompiled(result.file, compiled) : []),
        ...(checks.review ? reviewConfig(compiled, result.file) : []),
        ...(checkProgramCss?.(result.file, compiled.config.cssFiles ?? [], {
          checked: checkedCss,
        }) ?? []),
        ...(a11y ? checkProgramAccessibility(result.file, compiled) : []),
      ];
      for (const diagnostic of found) add(diagnostic);
    } catch (error) {
      add({
        file: result.file,
        severity: 'error',
        message: `checks clean but does not compile: ${error instanceof Error ? error.message : String(error)}`,
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: 2,
        code: 'compile-failed',
      });
    }
  }
  const byLine = (a: CheckDiagnostic, b: CheckDiagnostic) => a.line - b.line || a.column - b.column;
  const merged = results.map(result => {
    const added = extra.get(result.file);
    return added
      ? {
          ...result,
          diagnostics: [...result.diagnostics, ...withoutReported(added, result.diagnostics)].sort(
            byLine
          ),
        }
      : result;
  });
  const unchecked = [...extra.entries()]
    .filter(([file]) => !results.some(r => r.file === file))
    .map(([file, diagnostics]) => ({ file, diagnostics: [...diagnostics].sort(byLine) }));
  return [...merged, ...unchecked];
}

/**
 * The review warnings minus the container warnings the validation already
 * reports (spec 058 FR-050, I-4): `selector_not_in_layout` and
 * `timeline-container-not-in-layout` both range the timeline's `in` selector.
 */
function withoutReported(
  added: readonly CheckDiagnostic[],
  validated: readonly CheckDiagnostic[]
): CheckDiagnostic[] {
  return added.filter(
    d =>
      d.code !== 'timeline-container-not-in-layout' ||
      !validated.some(
        v => v.code === 'selector_not_in_layout' && v.line === d.line && v.column === d.column
      )
  );
}
