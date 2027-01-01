/**
 * The analysis of a project (spec 069): one list of rules, which `eligian check`, the language
 * server and the MCP server run over documents that are parsed and linked.
 */
import { type LangiumDocument, TextDocument } from 'langium';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import type { ReadText } from '../utils/program-files.js';
import type { AnalysisCode } from './codes.js';
import { ignoresIn } from './ignore.js';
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

export function analyze({
  documents,
  targets = documents,
  wholeProject,
  hasErrors = () => false,
  read,
}: AnalysisOptions): CheckDiagnostic[] {
  const sound = (document: LangiumDocument) => parsed(document) && !hasErrors(document);
  const project = openProject(documents, read);
  // What does not parse can have any import
  const isCertain = wholeProject && documents.every(parsed);
  const rules = RULES.filter(({ needsProject }) => isCertain || !needsProject);
  // Two programs with the same locales both find what is unused in them
  const reported = new Set<string>();

  return targets.filter(sound).flatMap(document => {
    const file = project.files.get(document.uri.toString());
    return file ? findingsOf(file) : [];
  });

  function findingsOf({ document, root, nodes }: ProjectFile): CheckDiagnostic[] {
    const ignores = ignoresIn(document);
    const silencing = new Set<string>();
    const found = rules.flatMap(rule =>
      rule.find({ document, root, nodes, project }).flatMap(found => {
        const diagnostic = toDiagnostic(document, rule.code, rule.severity, found);
        const key = `${diagnostic.file} ${diagnostic.line}:${diagnostic.column} ${rule.code}`;
        if (reported.has(key)) return [];
        reported.add(key);
        if (found.file) return [diagnostic];
        const ignored = ignores.filter(
          ({ codes, line, problem }) =>
            !problem && line === diagnostic.line - 1 && codes.includes(rule.code)
        );
        for (const { at } of ignored) silencing.add(`${at.offset} ${rule.code}`);
        return ignored.length > 0 ? [] : [diagnostic];
      })
    );
    const comments = ignores.flatMap(({ at, codes, problem }): CheckDiagnostic[] => {
      if (problem) {
        return [toDiagnostic(document, 'ignore-invalid', 'warning', { message: problem, at })];
      }
      // A rule that did not run says nothing about the comment for it
      const idle = codes.find(
        code =>
          !silencing.has(`${at.offset} ${code}`) &&
          RULES.every(rule => rule.code !== code || rules.includes(rule))
      );
      return idle
        ? [
            toDiagnostic(document, 'ignore-unused', 'warning', {
              message: `There is no '${idle}' to ignore here: remove the comment`,
              at,
            }),
          ]
        : [];
    });
    return [...found, ...comments].sort((a, b) => a.line - b.line || a.column - b.column);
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
