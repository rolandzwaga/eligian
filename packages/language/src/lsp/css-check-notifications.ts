import type { Diagnostic } from 'vscode-languageserver-types';
import { findingKind } from '../analysis/codes.js';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import type { EligiusLintParams } from './eligius-lint-notifications.js';

/**
 * The CSS check in the editor: the language server sends the findings in the
 * stylesheets of a program with this notification, a while after it validated
 * the program (as ELIGIUS_LINT_NOTIFICATION does for Eligius' lint).
 */
export const CSS_CHECK_NOTIFICATION = 'eligian/cssCheck';

/** The findings of one program per stylesheet: they replace everything sent for it before. */
export type CssCheckParams = EligiusLintParams;

/** The diagnostic source of a CSS finding */
export const CSS_CHECK_SOURCE = 'Eligian CSS';

/** LSP's DiagnosticSeverity */
const SEVERITY = { error: 1, warning: 2, info: 3, hint: 4 } as const;

/** LSP's DiagnosticTag.Unnecessary: the editor fades it out */
const UNNECESSARY = 1;

/** The findings of a program's CSS (or of another check: `source`) as diagnostics, per file. */
export function cssFindingsToParams(
  programUri: string,
  findings: readonly CheckDiagnostic[],
  fileUri: (file: string) => string,
  source: string = CSS_CHECK_SOURCE
): CssCheckParams {
  const files = new Map<string, Diagnostic[]>();
  for (const { file, severity, line, column, endLine, endColumn, message, code } of findings) {
    const uri = fileUri(file);
    files.set(uri, [
      ...(files.get(uri) ?? []),
      {
        range: {
          start: { line: line - 1, character: column - 1 },
          end: { line: endLine - 1, character: endColumn - 1 },
        },
        severity: SEVERITY[severity],
        source,
        code,
        message,
        ...(findingKind(code) === 'unused' ? { tags: [UNNECESSARY] } : {}),
      },
    ]);
  }
  return {
    programUri,
    files: [...files].map(([uri, diagnostics]) => ({ uri, diagnostics })),
  };
}
