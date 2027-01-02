/**
 * Everything in the editor beyond the validation (spec 069): a while after a validation the
 * language server sends what the program checks and the analysis of the folder find, with this
 * notification; the extension shows it in a diagnostic collection of its own. Not in the server's
 * own diagnostics: those are replaced on every validation, so it would flicker while typing.
 */
import type { Diagnostic } from 'vscode-languageserver-types';
import { findingKind, programCheckOf } from '../analysis/codes.js';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';

export const ANALYSIS_NOTIFICATION = 'eligian/analysis';

/** What was found for one program or library: it replaces everything sent for it before. */
export interface AnalysisParams {
  readonly programUri: string;
  /** Per file: the program, its libraries, its stylesheets, its layout, its translations */
  readonly files: ReadonlyArray<{ readonly uri: string; readonly diagnostics: Diagnostic[] }>;
}

/** LSP's DiagnosticSeverity */
const SEVERITY = { error: 1, warning: 2, info: 3, hint: 4 } as const;

/** LSP's DiagnosticTag.Unnecessary: the editor fades it out */
const UNNECESSARY = 1;

/** Where the editor says that a finding comes from */
const SOURCE = {
  lint: 'Eligius lint',
  review: 'Eligian review',
  css: 'Eligian CSS',
  html: 'Eligian HTML',
  a11y: 'Eligian accessibility',
} as const;

const sourceOf = (code: string): string => {
  const check = programCheckOf(code);
  return check ? SOURCE[check] : 'Eligian';
};

/** The findings of a program as diagnostics, per file. */
export function findingsToParams(
  programUri: string,
  findings: readonly CheckDiagnostic[],
  fileUri: (file: string) => string
): AnalysisParams {
  const files = new Map<string, Diagnostic[]>();
  for (const { file, severity, line, column, endLine, endColumn, message, code } of findings) {
    const uri = fileUri(file);
    const diagnostic: Diagnostic = {
      range: {
        start: { line: line - 1, character: column - 1 },
        end: { line: endLine - 1, character: endColumn - 1 },
      },
      severity: SEVERITY[severity],
      source: sourceOf(code),
      code,
      message,
      // Not a file: that would fade out its first line
      ...(findingKind(code) === 'unused' && code !== 'unused-file' ? { tags: [UNNECESSARY] } : {}),
    };
    files.set(uri, [...(files.get(uri) ?? []), diagnostic]);
  }
  return {
    programUri,
    files: [...files].map(([uri, diagnostics]) => ({ uri, diagnostics })),
  };
}
