/**
 * The checks of one program beyond the validation (spec 069): Eligius' lint, the review pass, its
 * stylesheets, its HTML and its accessibility. `eligian check`, the MCP server, the language server and so
 * the playground all run this list. A new check is an entry here, with its codes in codes.ts.
 *
 * Imported as `@eligian/language/program-checks` (a bundle of its own), not from the package root:
 * the extension host would carry css-tree and the resolver of `eligius/lint` otherwise.
 */
import { type CompiledProgram, checkProgramAccessibility } from '../a11y/a11y-check.js';
import { type EligiusLintFinding, lintCompiledConfig } from '../compiler/eligius-lint.js';
import type { HostModule } from '../compiler/operations/host-operations.js';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import { classesWithoutAnimation } from '../css/class-animation.js';
import { checkProgramCss } from '../css/css-check.js';
import { cssNames } from '../css/css-names.js';
import { checkProgramStyles } from '../css/style-check.js';
import { checkProgramHtml } from '../html/html-check.js';
import { type ReadText, readFromDisk } from '../utils/program-files.js';
import { PROGRAM_CHECKS, type ProgramCheck } from './codes.js';
import { reviewConfig } from './review.js';

export { LINT_RULES_CHECKED_BY_ELIGIAN } from '../compiler/eligius-lint.js';
export { packageInstalled, reviewConfig } from './review.js';

/** What `compileFile` and `tryCompileProgramWithMap` give */
export type CompiledResult = CompiledProgram & {
  readonly host?: HostModule;
  readonly templates?: Readonly<Record<string, string>>;
};

export interface ProgramToCheck {
  /** Its absolute path */
  readonly file: string;
  /** Absent for a program with errors: only its stylesheets are checked then */
  readonly compiled?: CompiledResult;
  /** The stylesheets that it imports, as it names them */
  readonly cssFiles: readonly string[];
  /** Reads what may use a class: what is open in an editor can be newer than the file */
  readonly read?: ReadText;
  /** Every program of the run or the workspace, by its absolute path */
  readonly programs?: readonly string[];
  /** What is done of the stylesheets, to report one that several programs share once */
  readonly checkedCss?: Set<string>;
}

const CHECKS: Readonly<
  Record<ProgramCheck, (program: ProgramToCheck) => readonly CheckDiagnostic[]>
> = {
  lint: ({ file, compiled }) => (compiled ? lintProgram(file, compiled) : []),
  review: ({ file, compiled }) => (compiled ? reviewConfig(compiled, file) : []),
  css: ({ file, compiled, cssFiles, read = readFromDisk, programs, checkedCss }) => {
    const names = cssNames(file, read, programs);
    return [
      ...checkProgramCss(file, cssFiles, { read, programs, checked: checkedCss, names }),
      ...(compiled
        ? [
            ...checkProgramStyles(compiled.program, names, checkedCss),
            ...classesWithoutAnimation(compiled.program, file, cssFiles, read),
          ]
        : []),
    ];
  },
  html: ({ file, compiled, read }) =>
    compiled ? checkProgramHtml(compiled.program, file, read) : [],
  a11y: ({ file, compiled }) => (compiled ? checkProgramAccessibility(file, compiled) : []),
};

/** What these checks find in a program, in its libraries and in its other files. */
export const checkProgram = (
  program: ProgramToCheck,
  checks: readonly ProgramCheck[]
): readonly CheckDiagnostic[] =>
  PROGRAM_CHECKS.filter(check => checks.includes(check)).flatMap(check => {
    try {
      return CHECKS[check](program);
    } catch (error) {
      // The others still have something to say
      return [failedCheck(program.file, check, error)];
    }
  });

function failedCheck(file: string, check: ProgramCheck, error: unknown): CheckDiagnostic {
  const reason = error instanceof Error ? error.message : String(error);
  return {
    file,
    severity: 'warning',
    message: `The check '${check}' of this program failed, so it found nothing: ${reason}`,
    line: 1,
    column: 1,
    endLine: 1,
    endColumn: 2,
    code: 'check-failed',
  };
}

/** The findings of Eligius' lint, at their source, with the code `eligius-<rule>`. */
export function lintProgram(
  file: string,
  { config, map, host, templates }: Omit<CompiledResult, 'program'>
): CheckDiagnostic[] {
  return lintCompiledConfig(config, map, host, Object.keys(templates ?? {})).map(finding =>
    toDiagnostic(file, finding)
  );
}

function toDiagnostic(file: string, finding: EligiusLintFinding): CheckDiagnostic {
  const { location } = finding;
  const line = location?.line ?? 1;
  const column = location?.column ?? 1;
  return {
    file: location?.file ?? file,
    severity: finding.severity,
    message: `${finding.message} (Eligius lint at ${finding.path || 'the configuration'})`,
    line,
    column,
    endLine: line,
    endColumn: column + (location?.length ?? 1),
    code: `eligius-${finding.rule}`,
  };
}
