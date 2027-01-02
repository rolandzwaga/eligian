/**
 * 'Remove …' for what nothing uses (spec 069), and 'Change to …' for a hint. The analysis runs again
 * for it: the finding comes back from the editor without its data, and the text can be newer than
 * the finding.
 */
import type { LangiumDocument } from 'langium';
import { type CodeAction, CodeActionKind, type Diagnostic } from 'vscode-languageserver';
import { analyze } from '../analysis/analyze.js';
import { ANALYSIS_CODES } from '../analysis/codes.js';

const CODES: ReadonlySet<unknown> = new Set(ANALYSIS_CODES);

export function removeUnusedCodeActions(
  document: LangiumDocument,
  documents: Iterable<LangiumDocument>,
  diagnostics: readonly Diagnostic[]
): CodeAction[] {
  const unused = diagnostics.filter(({ code }) => CODES.has(code));
  if (unused.length === 0) return [];
  const found = analyze({ documents: [...documents], targets: [document], wholeProject: true });
  return unused.flatMap((diagnostic): CodeAction[] => {
    const { start } = diagnostic.range;
    const fix = found.find(
      ({ code, line, column }) =>
        code === diagnostic.code && line === start.line + 1 && column === start.character + 1
    )?.data?.quickFix;
    if (!fix) return [];
    const range = {
      start: { line: fix.line - 1, character: fix.column - 1 },
      end: { line: fix.endLine - 1, character: fix.endColumn - 1 },
    };
    const name = document.textDocument.getText(diagnostic.range).split('\n')[0];
    return [
      {
        title: fix.newText ? `Change to ${fix.newText}` : `Remove '${name}'`,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        isPreferred: true,
        edit: { changes: { [document.uri.toString()]: [{ range, newText: fix.newText }] } },
      },
    ];
  });
}
