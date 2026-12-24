/**
 * Quick fix for a call of an unknown action or operation, and for a time that
 * names no mark or event label (`unresolved-reference`): "Unknown action:
 * haer. Did you mean: hare?" offers *Change to 'hare'*, which replaces the
 * called name. The suggestions come from the diagnostic's `data.suggestions`
 * (`validators/operation-call/operation-existence-validator.ts`,
 * `eligian-document-validator.ts`), closest first.
 */
import type { LangiumDocument } from 'langium';
import { type CodeAction, CodeActionKind, type Diagnostic } from 'vscode-languageserver-protocol';

const CODES: ReadonlySet<unknown> = new Set([
  'unknown-action-in-timeline-event',
  'unknown_operation',
  'unresolved-reference',
]);

export function unknownCallCodeActions(
  document: LangiumDocument,
  diagnostics: readonly Diagnostic[]
): CodeAction[] {
  return diagnostics
    .filter(diagnostic => CODES.has(diagnostic.code))
    .flatMap(diagnostic => {
      const data = diagnostic.data as { suggestions?: readonly string[] } | undefined;
      return (data?.suggestions ?? []).map(
        (suggestion, index): CodeAction => ({
          title: `Change to '${suggestion}'`,
          kind: CodeActionKind.QuickFix,
          diagnostics: [diagnostic],
          isPreferred: index === 0,
          edit: {
            changes: {
              [document.uri.toString()]: [{ range: diagnostic.range, newText: suggestion }],
            },
          },
        })
      );
    });
}
