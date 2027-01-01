/**
 * `eligian check <patterns...>`: report every diagnostic of the matched files.
 *
 * Exit codes: 0 when clean (warnings allowed up to --max-warnings),
 * 1 when there are errors or too many warnings, 2 for usage errors
 * (nothing matched, invalid options).
 *
 * Every program without errors is also compiled and checked by the program checks
 * (`@eligian/language/program-checks`): `lint` is Eligius' configuration lint, `review` the review
 * pass, `css` its stylesheets and `a11y` its accessibility. `checkPaths` is the check
 * `eligian_check` shares.
 */
import * as path from 'node:path';
import {
  type CheckFileResult,
  checkFiles,
  FINDING_KINDS,
  type FindingKind,
  findingKind,
  PROGRAM_CHECKS,
  type SelectorNotInLayout,
} from '@eligian/language';
import { Effect } from 'effect';
import { compileFile } from '../compile-file.js';
import { expandPatterns, isEligianFile, otherFile, projectOf } from './files.js';
import { CHECK_FORMATS, type CheckFormat, formatResults, summarize } from './reporters.js';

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
  /** The kinds of findings about the files together (default: all) */
  readonly kinds?: readonly FindingKind[];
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
    analysis: { ...projectOf(patterns, options.cwd), kinds: options.kinds },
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

/** The checks of one program (`@eligian/language/program-checks`) */
export interface CompiledChecks {
  /** Eligius' configuration lint */
  readonly lint: boolean;
  /** The review pass */
  readonly review: boolean;
  /** The CSS check, on by default */
  readonly css?: boolean;
  /** The accessibility check, on by default */
  readonly a11y?: boolean;
}

/** The check `eligian check` and `eligian_check` share: of the files, and of each program without errors. */
export async function checkPaths(
  files: readonly string[],
  options: {
    readonly selectorNotInLayout?: SelectorNotInLayout;
    readonly analysis?: NonNullable<Parameters<typeof checkFiles>[1]>['analysis'];
  } & CompiledChecks
): Promise<readonly CheckFileResult[]> {
  const { selectorNotInLayout, analysis, lint, review, css = true, a11y = true } = options;
  const isOn = { lint, review, css, a11y };
  const checks = PROGRAM_CHECKS.filter(check => isOn[check]);
  const checkedCss = new Set<string>();
  const programs = files.map(file => path.resolve(file)).filter(isEligianFile);
  const find = async (file: string) => {
    // Loaded when it is needed: css-tree is large
    const { checkProgram } = await import('@eligian/language/program-checks');
    const compiled = await compileFile(file);
    const cssFiles = compiled.config.cssFiles ?? [];
    return checkProgram({ file, compiled, cssFiles, programs, checkedCss }, checks);
  };
  return Effect.runPromise(
    checkFiles(files, {
      selectorNotInLayout,
      analysis,
      programs: checks.length > 0 ? { checks, find } : undefined,
    })
  );
}
