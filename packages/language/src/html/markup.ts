/**
 * The layout and the HTML imports of a program as elements with their place in the file, and which
 * of them a selector matches.
 */
import { compile } from 'css-select';
import { DomUtils, parseDocument } from 'htmlparser2';
import selectorParser from 'postcss-selector-parser';
import { subjectNodes } from '../css/selector-parser.js';

/** An element of htmlparser2's tree */
export type Element = ReturnType<typeof DomUtils.getElementsByTagName>[number];

export interface Markup {
  readonly file: string;
  readonly html: string;
  /** Every element, in document order */
  readonly elements: readonly Element[];
  /** The whole page, not a piece that an operation puts somewhere in it */
  readonly layout: boolean;
}

export function parseMarkup(file: string, html: string, layout: boolean): Markup {
  const document = parseDocument(html, { withStartIndices: true });
  const elements = DomUtils.getElementsByTagName('*', document, true).filter(
    element => !ancestors(element).some(({ name }) => name === 'template' || name === 'noscript')
  );
  return { file, html, elements, layout };
}

export function ancestors(element: Element): Element[] {
  const parent = element.parent;
  return parent && 'attribs' in parent ? [parent, ...ancestors(parent)] : [];
}

export const descendants = (element: Element): Element[] =>
  DomUtils.getElementsByTagName('*', element.children, true);

/** The last compound of every selector of a list: `#a .b, c > d` → `.b, d` */
function lastCompounds(selector: string): string {
  return selectorParser(root => {
    for (const one of root.nodes) {
      const subject = new Set(subjectNodes(one));
      for (const node of one.nodes.filter(node => !subject.has(node))) node.remove();
    }
  }).processSync(selector);
}

type Test = (element: Element) => boolean;

/** Reading a selector takes much longer than asking it about an element */
const tests = new WeakMap<Markup, Map<string, Test | undefined>>();

function testOf(markup: Markup, selector: string): Test | undefined {
  const known = tests.get(markup) ?? new Map<string, Test | undefined>();
  tests.set(markup, known);
  if (known.has(selector)) return known.get(selector);
  let test: Test | undefined;
  try {
    test = compile<Element['children'][number], Element>(
      markup.layout ? selector : lastCompounds(selector)
    );
  } catch {
    test = undefined;
  }
  known.set(selector, test);
  return test;
}

/**
 * Whether `selector` matches the element; undefined when that cannot be told (a selector of jQuery
 * or a mistake). What a piece of HTML ends up in is not known, so there only the last part counts.
 */
export function matches(markup: Markup, element: Element, selector: string): boolean | undefined {
  try {
    return testOf(markup, selector)?.(element);
  } catch {
    return undefined;
  }
}
