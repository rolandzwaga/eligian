import type { Diagnostic } from 'vscode-languageserver-types';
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

/** LSP's DiagnosticTag.Unnecessary: the editor fades it out */
const UNNECESSARY = 1;

/** The CSS findings of a program as diagnostics, per stylesheet. */
export function cssFindingsToParams(
  programUri: string,
  findings: readonly CheckDiagnostic[],
  fileUri: (file: string) => string
): CssCheckParams {
  const files = new Map<string, Diagnostic[]>();
  for (const { file, line, column, endLine, endColumn, message, code } of findings) {
    const uri = fileUri(file);
    files.set(uri, [
      ...(files.get(uri) ?? []),
      {
        range: {
          start: { line: line - 1, character: column - 1 },
          end: { line: endLine - 1, character: endColumn - 1 },
        },
        severity: 2,
        source: CSS_CHECK_SOURCE,
        code,
        message,
        ...(code === 'css-unused-class' ? { tags: [UNNECESSARY] } : {}),
      },
    ]);
  }
  return {
    programUri,
    files: [...files].map(([uri, diagnostics]) => ({ uri, diagnostics })),
  };
}
