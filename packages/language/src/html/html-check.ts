/**
 * The HTML check of `eligian check`, `eligian_check` and the language server (spec 072): the layout,
 * the HTML imports, and the texts that `setElementContent` puts in the page.
 *
 * - `html-invalid`: a tag that is not closed or closed in the wrong order, and an element that the
 *   browser puts somewhere else or leaves out (html-syntax.ts).
 * - `html-duplicate-id`: an id that the page has already.
 * - `html-script`: a script in a text.
 */
import { stripBom } from '@eligian/shared-utils';
import { type AstNode, AstUtils } from 'langium';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import { isInPackage } from '../css/program-stylesheets.js';
import type { Program } from '../generated/ast.js';
import { isOperationCall } from '../generated/ast.js';
import { type Followed, followElements, isIn } from '../typing/follow-elements.js';
import { textsOf } from '../typing/texts.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { type ReadText, readFromDisk } from '../utils/program-files.js';
import type { HtmlCode } from './html-check-codes.js';
import { htmlProblems } from './html-syntax.js';
import { descendants, type Element, type Markup, matches, parseMarkup } from './markup.js';
import { diagnosticInFile, type FileFinding, programMarkups } from './program-markup.js';

// --- The files --------------------------------------------------------------------

const inMarkup = ({ file, html }: Markup): readonly FileFinding[] =>
  htmlProblems(html).map(problem => ({ ...problem, file, code: 'html-invalid' }));

// --- The texts --------------------------------------------------------------------

interface TextFinding {
  readonly code: HtmlCode;
  readonly message: string;
  readonly node: AstNode;
}

/** The elements of the layout that can be selected; undefined when that is not known */
function selectedIn(layout: Markup, { selected }: Followed['now']): readonly Element[] | undefined {
  const found = selected.map(
    each =>
      each && layout.elements.filter(element => matches(layout, element, each.selector) !== false)
  );
  return found.length === 0 || found.some(each => !each || each.length === 0)
    ? undefined
    : found.flatMap(each => each ?? []);
}

/** The ids that `text` has and that stay in the page where it comes */
function idsTwice(
  text: string,
  layout: Markup,
  into: readonly Element[],
  overwrites: boolean
): readonly string[] {
  const gone = new Set(overwrites && into.length === 1 ? into.flatMap(descendants) : []);
  const there = new Set(
    layout.elements.filter(element => !gone.has(element)).map(({ attribs }) => attribs.id)
  );
  return parseMarkup('', text, false)
    .elements.map(({ attribs }) => attribs.id)
    .filter(id => id && there.has(id));
}

/** A script, and not one that only holds data */
const RUNS = /<script\b(?![^>]*\stype=(?!["']?(?:module|text\/javascript)\b))/i;

/** The HTML that the events and actions of `program` put in an element */
function textFindings(program: Program, layout: Markup | undefined): readonly TextFinding[] {
  const findings = new Map<string, TextFinding>();
  const check = ({ step, now, here }: Followed) => {
    if (!isOperationCall(step) || getOperationCallName(step) !== 'setElementContent') return;
    const [template, insertion] = step.args;
    if (!template) return;
    const into = layout && selectedIn(layout, now);
    const names = new Set(into?.map(({ name }) => name));
    const [parent] = names.size === 1 ? names : [];
    for (const { text, isOpen, at } of textsOf(template, here.scope)) {
      if (isOpen || !text.includes('<')) continue;
      const node = [at, template, here.call].find(each => each && isIn(program, each));
      if (!node) continue;
      const found = (code: HtmlCode, message: string) =>
        findings.set(`${node.$cstNode?.offset}:${message}`, { code, message, node });
      for (const { message } of htmlProblems(text, parent)) found('html-invalid', message);
      if (RUNS.test(text)) {
        found(
          'html-script',
          'This script runs each time the content is set, also after a seek. Put its code in an operation of a host module (extensions)'
        );
      }
      const hasChanged = now.gone.length > 0 || !into;
      for (const id of hasChanged ? [] : idsTwice(text, layout, into, !insertion)) {
        found(
          'html-duplicate-id',
          `The layout has an element with the id '${id}' already, so '#${id}' is two elements: use a class`
        );
      }
    }
  };
  followElements(program, () => {}, check);
  return [...findings.values()];
}

function atNode({ code, message, node }: TextFinding): readonly CheckDiagnostic[] {
  const range = node.$cstNode?.range;
  if (!range) return [];
  return [
    {
      file: AstUtils.getDocument(node).uri.fsPath,
      severity: 'warning',
      message,
      line: range.start.line + 1,
      column: range.start.character + 1,
      endLine: range.end.line + 1,
      endColumn: range.end.character + 1,
      code,
    },
  ];
}

/** What is wrong in the HTML of a program, each at its place. `file`: the program */
export function checkProgramHtml(
  program: Program,
  file: string,
  readText: ReadText = readFromDisk
): readonly CheckDiagnostic[] {
  // An editor does not count a byte order mark
  const read: ReadText = from => {
    const text = readText(from);
    return text === undefined ? undefined : stripBom(text);
  };
  const markups = programMarkups(program, file, read).filter(one => !isInPackage(one.file));
  const inFiles = [...new Map(markups.map(one => [one.file, one])).values()].flatMap(inMarkup);
  return [
    ...inFiles.map(finding => diagnosticInFile(finding, read)),
    ...textFindings(
      program,
      markups.find(({ layout }) => layout)
    ).flatMap(atNode),
  ];
}
