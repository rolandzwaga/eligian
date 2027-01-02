/**
 * The HTML check of `eligian check`, `eligian_check` and the language server (spec 072): the layout,
 * the HTML imports, and the texts that `setElementContent` puts in the page.
 *
 * - `html-invalid`: a tag that is not closed or closed in the wrong order, and an element that the
 *   browser puts somewhere else or leaves out (html-syntax.ts).
 * - `html-attribute`: a name or value of an attribute that a browser does not know (attributes.ts).
 * - `html-duplicate-id`: an id that the page has already.
 * - `html-target-missing`: `for`, `aria-labelledby` or `href="#…"` that points to nothing.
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
import { mentionOf } from '../utils/mentions.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { programFiles, type ReadText, readFromDisk } from '../utils/program-files.js';
import { attributeProblem } from './attributes.js';
import type { HtmlCode } from './html-check-codes.js';
import { htmlProblems } from './html-syntax.js';
import {
  ancestors,
  descendants,
  type Element,
  type Markup,
  matches,
  parseMarkup,
} from './markup.js';
import { diagnosticInFile, type FileFinding, programMarkups } from './program-markup.js';

// --- The files --------------------------------------------------------------------

const isForeign = (element: Element): boolean =>
  [element, ...ancestors(element)].some(({ name }) => name === 'svg' || name === 'math');

/** What the attributes of `element` have that a browser does not know */
function attributeMessages(element: Element): readonly string[] {
  if (element.name.includes('-')) return [];
  return Object.entries(element.attribs).flatMap(([name, value]) => {
    const problem = attributeProblem(name, value);
    if (!problem || (!problem.ofValue && isForeign(element))) return [];
    const { reason, suggestions } = problem;
    const hint = suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : '';
    return [`In <${element.name}>: ${reason}${hint}`];
  });
}

/** They hold the ids of other elements */
const REFERENCES: ReadonlySet<string> = new Set([
  ...['for', 'list', 'form', 'headers', 'popovertarget', 'commandfor'],
  ...['aria-activedescendant', 'aria-controls', 'aria-describedby', 'aria-details'],
  ...['aria-errormessage', 'aria-flowto', 'aria-labelledby', 'aria-owns'],
]);

/** What `element` points to on the page: an attribute, and the id in it */
const referencesOf = ({ attribs }: Element): readonly (readonly [string, string])[] =>
  Object.entries(attribs).flatMap(([name, value]) => {
    if (REFERENCES.has(name)) {
      return value
        .split(/\s+/)
        .filter(Boolean)
        .map(id => [name, id] as const);
    }
    const isLink = name === 'href' && /^#[^/]/.test(value) && value.toLowerCase() !== '#top';
    return isLink ? [[name, value.slice(1)] as const] : [];
  });

/** `isThere`: whether the page has, or can get, an element with the id */
function inMarkup(
  { file, html, elements }: Markup,
  isThere: (id: string) => boolean
): readonly FileFinding[] {
  const at = (element: Element, code: HtmlCode, message: string): FileFinding => {
    const start = element.startIndex ?? 0;
    return { file, code, message, start, end: start + element.name.length + 1 };
  };
  // A template is a page of its own
  const own = elements.filter(each => !ancestors(each).some(({ name }) => name === 'template'));
  const ids = own.map(({ attribs }) => attribs.id);
  return [
    ...htmlProblems(html).map(problem => ({ ...problem, file, code: 'html-invalid' })),
    ...elements.flatMap(element =>
      attributeMessages(element).map(message => at(element, 'html-attribute', message))
    ),
    ...own.flatMap((element, index) => {
      const { id } = element.attribs;
      return id && ids.indexOf(id) < index
        ? [
            at(
              element,
              'html-duplicate-id',
              `The id '${id}' is on another element too: use a class`
            ),
          ]
        : [];
    }),
    ...own.flatMap(element =>
      referencesOf(element)
        .filter(([, id]) => !isThere(id))
        .map(([name, id]) =>
          at(
            element,
            'html-target-missing',
            `The ${name} of this <${element.name}> points to '${id}', and there is no element with that id`
          )
        )
    ),
  ];
}

/** Every id in the files, and what the other texts of the program name */
function idsOf(markups: readonly Markup[], file: string, read: ReadText): (id: string) => boolean {
  const ids = new Set(
    markups.flatMap(({ elements }) => elements.map(({ attribs }) => attribs.id)).filter(Boolean)
  );
  const inHtml = new Set(markups.map(each => each.file));
  let others: readonly string[] | undefined;
  return id => {
    if (ids.has(id)) return true;
    others ??= [...programFiles(file, read)].flatMap(([from, text]) =>
      text === undefined || inHtml.has(from) || from.endsWith('.css') ? [] : [text]
    );
    const mention = mentionOf(id);
    return others.some(text => mention.test(text));
  };
}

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
      for (const message of parseMarkup('', text, false).elements.flatMap(attributeMessages)) {
        found('html-attribute', message);
      }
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
  const isThere = idsOf(markups, file, read);
  const inFiles = [...new Map(markups.map(one => [one.file, one])).values()].flatMap(each =>
    inMarkup(each, isThere)
  );
  return [
    ...inFiles.map(finding => diagnosticInFile(finding, read)),
    ...textFindings(
      program,
      markups.find(({ layout }) => layout)
    ).flatMap(atNode),
  ];
}
