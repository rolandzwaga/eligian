/**
 * The analysis of a project (spec 069): one list of rules, which `eligian check`, the language
 * server and the MCP server run over documents that are parsed and linked.
 */
import { type LangiumDocument, TextDocument } from 'langium';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import type { ReadText } from '../utils/program-files.js';
import type { AnalysisCode } from './codes.js';
import { openProject, type ProjectFile } from './project.js';
import type { Found, Rule, Span } from './rule.js';
import { UNUSED_RULES } from './unused.js';
import { unusedLocaleKey } from './unused-locale-keys.js';

const RULES: readonly Rule[] = [...UNUSED_RULES, unusedLocaleKey];

export interface AnalysisOptions {
  /** The linked documents: what is analyzed, and what that imports or is imported by */
  readonly documents: readonly LangiumDocument[];
  /** What to report about (default: all documents) */
  readonly targets?: readonly LangiumDocument[];
  /** The documents are all there are: without it, rules that need to know this are left out */
  readonly wholeProject: boolean;
  /** Of a file with an error nothing is certain */
  readonly hasErrors?: (document: LangiumDocument) => boolean;
  readonly read?: ReadText;
}

const parsed = ({ parseResult }: LangiumDocument): boolean =>
  parseResult.lexerErrors.length === 0 && parseResult.parserErrors.length === 0;

/** The codes of which `analyze` runs every rule: two can have the same code */
export function rulesRun({
  documents,
  wholeProject,
}: Pick<AnalysisOptions, 'documents' | 'wholeProject'>): ReadonlySet<string> {
  const rules = rulesFor(documents, wholeProject);
  return new Set(
    RULES.filter(({ code }) => RULES.every(rule => rule.code !== code || rules.includes(rule))).map(
      ({ code }) => code
    )
  );
}

function rulesFor(documents: readonly LangiumDocument[], wholeProject: boolean): readonly Rule[] {
  // What does not parse can have any import
  const certain = wholeProject && documents.every(parsed);
  return RULES.filter(({ needsProject }) => certain || !needsProject);
}

export function analyze({
  documents,
  targets = documents,
  wholeProject,
  hasErrors = () => false,
  read,
}: AnalysisOptions): CheckDiagnostic[] {
  const sound = (document: LangiumDocument) => parsed(document) && !hasErrors(document);
  const project = openProject(documents, read);
  const rules = rulesFor(documents, wholeProject);
  // Two programs with the same locales both find what is unused in them
  const reported = new Set<string>();

  return targets.filter(sound).flatMap(document => {
    const file = project.files.get(document.uri.toString());
    return file ? findingsOf(file) : [];
  });

  function findingsOf({ document, root, nodes }: ProjectFile): CheckDiagnostic[] {
    return rules
      .flatMap(rule =>
        rule.find({ document, root, nodes, project }).flatMap(found => {
          const diagnostic = toDiagnostic(document, rule.code, rule.severity, found);
          const key = `${diagnostic.file} ${diagnostic.line}:${diagnostic.column} ${rule.code}`;
          if (reported.has(key)) return [];
          reported.add(key);
          return [diagnostic];
        })
      )
      .sort((a, b) => a.line - b.line || a.column - b.column);
  }
}

function toDiagnostic(
  document: LangiumDocument,
  code: AnalysisCode,
  severity: CheckDiagnostic['severity'],
  { message, at, file, remove }: Found
): CheckDiagnostic {
  const text = file ? TextDocument.create('', 'json', 0, file.text) : document.textDocument;
  const range = ({ offset, end }: Span) => {
    const from = text.positionAt(offset);
    const to = text.positionAt(end);
    return {
      line: from.line + 1,
      column: from.character + 1,
      endLine: to.line + 1,
      endColumn: to.character + 1,
    };
  };
  return {
    file: file?.path ?? document.uri.fsPath,
    severity,
    message,
    ...range(at),
    code,
    ...(remove ? { data: { quickFix: { ...range(remove), newText: '' } } } : {}),
  };
}
