/**
 * `// eligian-ignore unused-action, class-never-removed` silences these findings on the next line
 * with code (spec 069, D7), whichever check they come from. Of the errors only those of
 * `canSilenceError`, and only with a reason (`-- <reason>`; spec 072, D18). A comment without a
 * code, or that silences nothing, is a finding itself.
 */
import { blankComments } from '@eligian/shared-utils/program-scan';
import { TextDocument } from 'langium';
import type { CheckDiagnostic, CheckSeverity } from '../compiler/pipeline/check.js';
import {
  ANALYSIS_CODES,
  canSilenceError,
  IMPORTER_DRIVEN_CODES,
  isFindingCode,
  type ProgramCheck,
  programCheckOf,
} from './codes.js';

/**
 * A comment; a text comes first, because what looks like a comment in it is none. Without its end
 * it goes on to the end of the file: looking again from the next quote would take ages.
 */
const TEXT_OR_COMMENT =
  /"(?:\\[\s\S]?|[^"\\])*(?:"|$)|'(?:\\[\s\S]?|[^'\\])*(?:'|$)|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;
const IGNORE = /^(?:\/\/|\/\*+)\s*eligian-ignore\b[ \t:]*([^*\n\r]*)/;
const ANALYSIS: ReadonlySet<string> = new Set(ANALYSIS_CODES);

interface Ignore {
  readonly offset: number;
  readonly end: number;
  readonly codes: readonly string[];
  /** What the author writes after `--` */
  readonly reason?: string;
  /** What is wrong with the comment */
  readonly problem?: string;
  /** The line that it is about, from 1 */
  readonly line: number | undefined;
}

/** What is known of a finding, from a validator or from any other check */
interface Silenceable {
  readonly code: string;
  readonly severity: CheckSeverity;
  /** From 1 */
  readonly line: number;
}

function problemOf(codes: readonly string[]): string | undefined {
  if (codes.length === 0) return 'Name what to ignore, such as `// eligian-ignore unused-action`';
  const unknown = codes.find(code => !isFindingCode(code));
  return unknown && `'${unknown}' cannot be ignored: it is not the code of a finding in this file`;
}

export function ignoresIn(text: string): readonly Ignore[] {
  if (!text.includes('eligian-ignore')) return [];
  const code = blankComments(text);
  return [...text.matchAll(TEXT_OR_COMMENT)].flatMap(({ 0: comment, index }): Ignore[] => {
    const match = IGNORE.exec(comment);
    if (!match) return [];
    // What follows the codes is the reason: `unused-action -- the host starts it`
    const [list, ...rest] = match[1].split(/\s--|\s—/);
    const reason = rest.join(' --').trim();
    const codes = list.split(/[\s,]+/).filter(Boolean);
    const end = index + comment.length;
    const next = code.slice(end).search(/\S/);
    const problem = problemOf(codes);
    return [
      {
        offset: index,
        end,
        codes,
        line: next < 0 ? undefined : text.slice(0, end + next).split('\n').length,
        ...(reason ? { reason } : {}),
        ...(problem ? { problem } : {}),
      },
    ];
  });
}

/** Whether the comment is about the finding, also when it is not allowed to silence it */
const isAbout = ({ problem, line, codes }: Ignore, finding: Silenceable): boolean =>
  !problem && line === finding.line && codes.includes(finding.code);

const silences = (ignore: Ignore, finding: Silenceable): boolean =>
  isAbout(ignore, finding) &&
  (finding.severity !== 'error' || (canSilenceError(finding.code) && !!ignore.reason));

/** The comment that silences the finding */
export const silencedBy = (
  ignores: readonly Ignore[],
  finding: Silenceable
): { readonly reason?: string } | undefined => ignores.find(ignore => silences(ignore, finding));

export const isSilenced = (ignores: readonly Ignore[], finding: Silenceable): boolean =>
  silencedBy(ignores, finding) !== undefined;

/** Why an error stays although a comment is about it */
function refusal(ignore: Ignore, findings: readonly Silenceable[]): string | undefined {
  const error = findings.find(
    finding =>
      finding.severity === 'error' && isAbout(ignore, finding) && !silences(ignore, finding)
  );
  return (
    error &&
    (canSilenceError(error.code)
      ? `'${error.code}' is an error here: correct it. Only when it is not true, say why: \`// eligian-ignore ${error.code} -- <reason>\``
      : `'${error.code}' is an error, which cannot be ignored: correct it`)
  );
}

/** What ran over a file: only then a comment can be without use */
export interface Ran {
  readonly isProgram: boolean;
  readonly checks: readonly ProgramCheck[];
  /** The rules of the analysis, by code */
  readonly rules: ReadonlySet<string>;
  /** The warnings of the type check */
  readonly types: boolean;
  /** Without an error in the file: only then it is certain that a comment has no use */
  readonly isComplete: boolean;
}

/** The codes of the type check that are, or can be, a warning */
const TYPE_CHECKS: ReadonlySet<string> = new Set([
  'parameter_type',
  'captions-missing',
  'event-not-from-element',
  'interactions-conflict',
  'translation-missing',
  'translation-placeholders',
  'unknown-field',
  'operation-data-not-set',
  'comparison-never-equal',
  'condition-always-same',
  'controller-added-twice',
  'controller-not-added',
  'element-gone',
  'empty-list',
  'event-not-heard',
  'event-not-sent',
  'unknown-language',
  'global-data-not-set',
  'variable-not-set',
  'storage-key-not-saved',
  'longer-than-event',
  'parameter-two-types',
  'selector_not_in_layout',
  'unreachable-operation',
]);

function hasRun(code: string, ran: Ran): boolean {
  const { isProgram, checks, rules, types } = ran;
  const check = programCheckOf(code);
  // What these find in a library, they find through the programs that use it: not all may be here
  if (check) return isProgram && checks.includes(check);
  if (IMPORTER_DRIVEN_CODES.has(code)) return isProgram;
  if (ANALYSIS.has(code)) return rules.has(code);
  return types || !TYPE_CHECKS.has(code);
}

/** The findings about the comments themselves, given all that was found, also what they silence */
export function ignoreFindings(
  file: string,
  text: string,
  findings: readonly Silenceable[],
  ran: Ran
): CheckDiagnostic[] {
  const ignores = ignoresIn(text);
  const document = TextDocument.create('', 'eligian', 0, text);
  return ignores.flatMap((ignore): CheckDiagnostic[] => {
    const problem = ignore.problem ?? refusal(ignore, findings);
    const idle = ignore.codes.find(
      code =>
        ran.isComplete &&
        hasRun(code, ran) &&
        !findings.some(finding => finding.code === code && silences(ignore, finding))
    );
    const found = problem
      ? { code: 'ignore-invalid', message: problem }
      : idle && {
          code: 'ignore-unused',
          message: `There is no '${idle}' to ignore here: remove the comment`,
        };
    if (!found) return [];
    const from = document.positionAt(ignore.offset);
    const to = document.positionAt(ignore.end);
    return [
      {
        file,
        severity: 'warning',
        ...found,
        line: from.line + 1,
        column: from.character + 1,
        endLine: to.line + 1,
        endColumn: to.character + 1,
      },
    ];
  });
}
