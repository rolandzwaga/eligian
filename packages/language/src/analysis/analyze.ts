/**
 * The analysis of a project (spec 069): one list of rules, which `eligian check`, the language
 * server and the MCP server run over documents that are parsed and linked.
 */
import { type LangiumDocument, TextDocument } from 'langium';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import type { ReadText } from '../utils/program-files.js';
import { type AnalysisCode, FINDING_KINDS, type FindingKind, findingKind } from './codes.js';
import { largeAction } from './complexity.js';
import { repeatedOperations } from './duplicates.js';
import { HINT_RULES } from './hints.js';
import { openProject, type ProjectFile } from './project.js';
import type { Found, ProjectRule, Rule, Span } from './rule.js';
import { STRUCTURE_RULES } from './structure.js';
import { UNUSED_RULES } from './unused.js';
import { unusedFile } from './unused-files.js';
import { unusedLocaleKey } from './unused-locale-keys.js';

const RULES: readonly (Rule | ProjectRule)[] = [
  ...UNUSED_RULES,
  unusedLocaleKey,
  unusedFile,
  repeatedOperations,
  ...STRUCTURE_RULES,
  largeAction,
  ...HINT_RULES,
];

export interface AnalysisOptions {
  /** The linked documents: what is analyzed, and what that imports or is imported by */
  readonly documents: readonly LangiumDocument[];
  /** What to report about (default: all documents) */
  readonly targets?: readonly LangiumDocument[];
  /** The documents are all there are: without it, rules that need to know this are left out */
  readonly wholeProject: boolean;
  /** Directories of which every file belongs to the project: without them no file is unused */
  readonly folders?: readonly string[];
  /** The kinds of findings to look for (default: all) */
  readonly kinds?: readonly FindingKind[];
  /** Of a file with an error nothing is certain */
  readonly hasErrors?: (document: LangiumDocument) => boolean;
  readonly read?: ReadText;
}

const parsed = ({ parseResult }: LangiumDocument): boolean =>
  parseResult.lexerErrors.length === 0 && parseResult.parserErrors.length === 0;

type RuleOptions = Pick<AnalysisOptions, 'documents' | 'wholeProject' | 'kinds'>;

/** The codes of which `analyze` runs every rule: two can have the same code */
export function rulesRun(options: RuleOptions): ReadonlySet<string> {
  const rules = rulesFor(options);
  return new Set(
    RULES.filter(({ code }) => RULES.every(rule => rule.code !== code || rules.includes(rule))).map(
      ({ code }) => code
    )
  );
}

function rulesFor({
  documents,
  wholeProject,
  kinds = FINDING_KINDS,
}: RuleOptions): readonly (Rule | ProjectRule)[] {
  // What does not parse can have any import
  const certain = wholeProject && documents.every(parsed);
  return RULES.filter(
    ({ code, needsProject }) =>
      kinds.includes(findingKind(code) as FindingKind) && (certain || !needsProject)
  );
}

const byPath = (a: ProjectFile, b: ProjectFile) =>
  a.document.uri.path < b.document.uri.path ? -1 : 1;

export function analyze(options: AnalysisOptions): CheckDiagnostic[] {
  const { documents, targets = documents, hasErrors = () => false, folders = [], read } = options;
  const sound = (document: LangiumDocument) => parsed(document) && !hasErrors(document);
  const project = openProject(documents, read);
  const rules = rulesFor(options);
  const reportedAbout = new Set(targets.filter(sound).map(({ uri }) => uri.toString()));
  const isTarget = ({ uri }: LangiumDocument) => reportedAbout.has(uri.toString());
  const all = [...project.files.values()].filter(({ document }) => sound(document)).sort(byPath);
  const files = all.filter(({ document }) => isTarget(document));
  const others = all.filter(({ document }) => !isTarget(document));
  // Two programs with the same locales both find what is unused in them
  const reported = new Set<string>();

  const found = rules.flatMap(rule => {
    const diagnostic = (document: LangiumDocument | undefined, each: Found) =>
      toDiagnostic(document, rule.code, rule.severity, each);
    return 'find' in rule
      ? files.flatMap(({ document, root, nodes }) =>
          rule
            .find({ document, root, nodes, project })
            .map(each => ({ owner: document, diagnostic: diagnostic(document, each) }))
        )
      : rule
          .findIn({ project, files: [...files, ...others], folders })
          .filter(({ document }) => !document || isTarget(document))
          .map(each => ({ owner: each.document, diagnostic: diagnostic(each.document, each) }));
  });
  const once = found.filter(({ diagnostic: { file, line, column, code } }) => {
    const key = `${file} ${line}:${column} ${code}`;
    if (reported.has(key)) return false;
    reported.add(key);
    return true;
  });
  // In the order of the files that are asked for; what has none comes last
  return [...targets, undefined].flatMap(target =>
    once
      .filter(({ owner }) => owner === target)
      .map(({ diagnostic }) => diagnostic)
      .sort((a, b) => a.line - b.line || a.column - b.column)
  );
}

function toDiagnostic(
  document: LangiumDocument | undefined,
  code: AnalysisCode,
  severity: CheckDiagnostic['severity'],
  { message, at, file, remove, replace }: Found
): CheckDiagnostic {
  const text = file ? TextDocument.create('', 'json', 0, file.text) : document!.textDocument;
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
  const fix = remove ? { ...range(remove), newText: '' } : undefined;
  const quickFix = replace === undefined ? fix : { ...range(at), newText: replace };
  return {
    file: file?.path ?? document!.uri.fsPath,
    severity,
    message,
    ...range(at),
    code,
    ...(quickFix ? { data: { quickFix } } : {}),
  };
}
