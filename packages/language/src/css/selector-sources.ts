/**
 * The class names and ids a selector may use (audit feature idea #18): the
 * ones defined in the imported CSS and the ones present in the layout HTML,
 * where most ids live. Class-name arguments (`addClass("x")`) still need a CSS
 * class: only selectors are matched against the layout as well.
 */
import type { AstNode, ValidationAcceptor } from 'langium';
import type { EligianServices } from '../eligian-module.js';
import { isDefaultImport, type Program } from '../generated/ast.js';
import {
  type LayoutElements,
  readLayoutHtml,
  scanLayoutElements,
} from '../html/layout-elements.js';
import { diagnosticCode } from '../validators/codes.js';
import { parseSelector } from './selector-parser.js';

export interface SelectorNames {
  readonly classes: Set<string>;
  readonly ids: Set<string>;
  /** Those of the imported CSS alone */
  readonly cssClasses: Set<string>;
  readonly cssIds: Set<string>;
}

interface Reading {
  layout?: { readonly elements: LayoutElements | undefined };
  names?: SelectorNames;
}

/**
 * What the validation that runs for a program has read: hundreds of selectors ask for the same
 * names, and outside the editor the layout comes from the disk. Nothing is kept after it, because
 * a stylesheet or a layout can change before the next one.
 */
const readings = new WeakMap<AstNode, Reading>();

/** Reads the layout and collects the names for `root` once while `validate` runs. */
export async function readingNamesOnce<T>(root: AstNode, validate: () => Promise<T>): Promise<T> {
  const reading: Reading = {};
  readings.set(root, reading);
  try {
    return await validate();
  } finally {
    if (readings.get(root) === reading) readings.delete(root);
  }
}

/** Scans by layout text (validation asks for the same layout many times per document). */
const scans = new Map<string, LayoutElements>();
const MAX_SCANS = 8;

function scan(html: string): LayoutElements {
  let elements = scans.get(html);
  if (!elements) {
    elements = scanLayoutElements(html);
    if (scans.size >= MAX_SCANS) scans.delete(scans.keys().next().value as string);
    scans.set(html, elements);
  }
  return elements;
}

/** The layout's elements for `program`, or undefined without a (readable) layout import. */
export function layoutElementsOf(
  services: EligianServices,
  program: Program,
  documentUri: string
): LayoutElements | undefined {
  const reading = readings.get(program);
  if (reading?.layout) return reading.layout.elements;
  const html = readLayoutHtml(
    program,
    services.html.HTMLRegistry.getHTMLForDocument(documentUri)?.content
  );
  const elements = html === undefined ? undefined : scan(html);
  if (reading) reading.layout = { elements };
  return elements;
}

/** CSS classes and ids of the document, plus those of its layout HTML. */
export function selectorNames(
  services: EligianServices,
  program: Program,
  documentUri: string
): SelectorNames {
  const reading = readings.get(program);
  if (reading?.names) return reading.names;
  const cssClasses = services.css.CSSRegistry.getClassesForDocument(documentUri);
  const cssIds = services.css.CSSRegistry.getIDsForDocument(documentUri);
  const layout = layoutElementsOf(services, program, documentUri);
  const names: SelectorNames = {
    classes: new Set([...cssClasses, ...(layout?.classes ?? [])]),
    ids: new Set([...cssIds, ...(layout?.ids ?? [])]),
    cssClasses,
    cssIds,
  };
  if (reading) reading.names = names;
  return names;
}

/**
 * `eligian.validation.selectorNotInLayout` (off by default): warn about a
 * selector id (and, with `all`, class) that the CSS defines but the imported
 * layout HTML does not contain, so it only matches an element an operation
 * creates at runtime. Names in neither are already errors; without a layout
 * import there is nothing to compare with.
 */
export function reportNotInLayout(
  selector: string,
  node: AstNode,
  services: EligianServices,
  program: Program,
  documentUri: string,
  accept: ValidationAcceptor,
  property?: string
): void {
  const mode = services.validation.Settings.selectorNotInLayout;
  if (mode === 'off') return;
  const layout = layoutElementsOf(services, program, documentUri);
  if (!layout) return;
  const { classes, ids, valid } = parseSelector(selector);
  if (!valid) return;
  const { cssClasses, cssIds } = selectorNames(services, program, documentUri);
  const layoutFile = layoutFileName(program);
  const report = (name: string) =>
    accept(
      'warning',
      `'${name}' is not in the layout (${layoutFile}): the selector only matches an element that an operation creates at runtime`,
      {
        node,
        ...(property ? { property: property as never } : {}),
        code: diagnosticCode('selector_not_in_layout'),
      }
    );
  for (const id of ids) {
    if (!layout.ids.has(id) && cssIds.has(id)) report(`#${id}`);
  }
  if (mode !== 'all') return;
  for (const name of classes) {
    if (!layout.classes.has(name) && cssClasses.has(name)) {
      report(`.${name}`);
    }
  }
}

/** `layout.html` (the file name of the layout import), for messages. */
function layoutFileName(program: Program): string {
  const layout = program.statements.find(s => isDefaultImport(s) && s.type === 'layout');
  return layout && isDefaultImport(layout)
    ? (layout.path.split(/[/]/).pop() ?? layout.path)
    : 'layout';
}
