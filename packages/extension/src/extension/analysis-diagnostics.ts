/**
 * What the language server finds a while after a validation (ANALYSIS_NOTIFICATION), in a
 * diagnostic collection of its own, so the server's validations do not replace it while typing.
 */
import { ANALYSIS_NOTIFICATION, type AnalysisParams, messageText } from '@eligian/language';
import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';

/** A finding as the server sends it (an LSP diagnostic) */
type Diagnostic = AnalysisParams['files'][number]['diagnostics'][number];

/**
 * The findings per program, merged per file: a library used by two programs
 * gets the findings of both, a finding reported by both once.
 */
export class FindingStore {
  private readonly programs = new Map<string, Map<string, Diagnostic[]>>();

  /** Replace a program's findings; returns the files whose findings may have changed. */
  update(params: AnalysisParams): string[] {
    const before = this.programs.get(params.programUri);
    const files = new Map(params.files.map(f => [f.uri, f.diagnostics] as const));
    if (files.size > 0) {
      this.programs.set(params.programUri, files);
    } else {
      this.programs.delete(params.programUri);
    }
    return [...new Set([...(before?.keys() ?? []), ...files.keys()])];
  }

  /** The findings in a file, of every program. */
  get(uri: string): Diagnostic[] {
    const seen = new Set<string>();
    const result: Diagnostic[] = [];
    for (const files of this.programs.values()) {
      for (const diagnostic of files.get(uri) ?? []) {
        const { start, end } = diagnostic.range;
        const key = `${start.line}:${start.character}-${end.line}:${end.character} ${diagnostic.code} ${messageText(diagnostic.message)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(diagnostic);
      }
    }
    return result;
  }
}

function toVscode(diagnostic: Diagnostic): vscode.Diagnostic {
  const { start, end } = diagnostic.range;
  const result = new vscode.Diagnostic(
    new vscode.Range(start.line, start.character, end.line, end.character),
    messageText(diagnostic.message),
    // The protocol counts from 1, VS Code from 0
    (diagnostic.severity ?? 2) - 1
  );
  result.source = diagnostic.source;
  if (diagnostic.code !== undefined) result.code = diagnostic.code;
  // The numbers of the tags are the same in both
  if (diagnostic.tags) result.tags = [...diagnostic.tags];
  return result;
}

/** Show the findings of the language server in Problems; what nothing uses is faded out. */
export function registerAnalysisDiagnostics(client: LanguageClient): vscode.Disposable {
  const collection = vscode.languages.createDiagnosticCollection('eligian-analysis');
  const store = new FindingStore();
  const listener = client.onNotification(ANALYSIS_NOTIFICATION, (params: AnalysisParams) => {
    for (const uri of store.update(params)) {
      const findings = store.get(uri);
      const target = vscode.Uri.parse(uri);
      if (findings.length > 0) {
        collection.set(target, findings.map(toVscode));
      } else {
        collection.delete(target);
      }
    }
  });
  return vscode.Disposable.from(listener, collection);
}
