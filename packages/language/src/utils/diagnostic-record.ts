/** What the findings of every check have in common, read from a diagnostic of the protocol. */
import { type Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-types';
import type { CheckSeverity } from '../compiler/pipeline/check.js';

const SEVERITY: Record<number, CheckSeverity> = {
  [DiagnosticSeverity.Error]: 'error',
  [DiagnosticSeverity.Warning]: 'warning',
  [DiagnosticSeverity.Information]: 'info',
  [DiagnosticSeverity.Hint]: 'hint',
};

export const severityOf = ({ severity }: Diagnostic): CheckSeverity =>
  SEVERITY[severity ?? DiagnosticSeverity.Error] ?? 'error';

/** `code`, else `data.code`; `'uncoded'` (not a registry code) when there is neither. */
export function codeOf(diagnostic: { code?: unknown; data?: unknown }): string {
  const code = diagnostic.code ?? (diagnostic.data as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' || typeof code === 'number' ? String(code) : 'uncoded';
}

/** Its code, severity and line (from 1) */
export const codeAndLine = (diagnostic: Diagnostic) => ({
  code: codeOf(diagnostic),
  severity: severityOf(diagnostic),
  line: diagnostic.range.start.line + 1,
});
