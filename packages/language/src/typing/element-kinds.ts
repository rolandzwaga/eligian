/**
 * Whether the element that an operation or controller gets is one that it can work with (spec 071):
 * `selectElement("#a") getFormData()` throws when `#a` is a `<div>`. Each event and action is
 * followed from its first step, into the actions that it calls, with the selector that was used last.
 */
import { type AstNode, GrammarUtils } from 'langium';
import { isObjectLiteral, type OperationCall, type Program } from '../generated/ast.js';
import { descendants, type Element, matches } from '../html/markup.js';
import type { PageElements } from '../html/page-elements.js';
import { findSimilar } from '../utils/similar-names.js';
import { typeOf } from './expression-types.js';
import { writtenAt } from './follow.js';
import { type ElementUse, followElements, type Here, isIn } from './follow-elements.js';
import type { Place } from './misfits.js';
import { ANY, type Field, members, type Type } from './types.js';

/** What an operation or controller asks of an element, in the words of an author */
export const ELEMENT_KINDS: Readonly<Record<string, string>> = {
  getFormData: 'a <form>',
  validateForm: 'a <form>',
  setFormValue: 'a form field',
  toggleFormElement: 'an element that can be disabled, such as a <button>',
  setFocus: 'an element that can have the focus (a field, a button, a link, or one with tabindex)',
  setElementContent: 'an element that can have content',
  setElementText: 'an element that can have content',
  getTextContent: 'an element that can have content',
  ScrubberController: 'a slider, <input type="range">',
  LanguageController: 'an element with a button for each language',
};

// --- What is in the page ----------------------------------------------------------

/** The attributes and inner elements that `needed` asks for: a program can add them later */
const changeable = (needed: string): readonly string[] => [
  ...[...needed.matchAll(/\[([\w-]+)/g)].map(([, name]) => name),
  ...[...needed.matchAll(/:has\((\w+)/g)].map(([, name]) => name),
];

/** `a <div>`, `an <input>`, `an <h1>` */
const nameOf = ({ name }: Element): string =>
  `${/^(?:[aeio]|h\d)/.test(name) ? 'an' : 'a'} <${name}>`;

/** What the selector matches, when none of it is what `needed` asks for: `a <div>` */
function misfit(page: PageElements, selector: string, needed: string): string | undefined {
  const elements = page.elementsOf(selector);
  if (!elements) return undefined;
  const isCustom = ({ name }: Element) => name.includes('-');
  const canFit = elements.some(
    element => isCustom(element) || matches(page.layout, element, needed) !== false
  );
  if (canFit || changeable(needed).some(page.canCreate)) return undefined;
  return [...new Set(elements.map(nameOf))].join(' or ');
}

const FIELDS: ReadonlySet<string> = new Set(['input', 'select', 'textarea']);

/** The names of the fields in the forms that the selectors match; undefined when there can be more */
function fieldNames(page: PageElements, selectors: readonly string[]): string[] | undefined {
  const forms = selectors.map(page.elementsOf);
  if (forms.length === 0 || forms.some(elements => !elements)) return undefined;
  const elements = forms.flatMap(each => each ?? []);
  if (elements.some(({ name }) => name !== 'form')) return undefined;
  if (['input', 'select', 'textarea', 'name'].some(page.canCreate)) return undefined;
  const linked = page.layout.elements.filter(({ attribs }) =>
    elements.some(form => attribs.form !== undefined && attribs.form === form.attribs.id)
  );
  const fields = [...elements.flatMap(descendants), ...linked].filter(({ name }) =>
    FIELDS.has(name)
  );
  return [...new Set(fields.flatMap(({ attribs }) => attribs.name || []))];
}

/** What `getFormData` gives for the form that `selected` is */
export function formDataType(page: PageElements | undefined, selected: Type | undefined): Type {
  const selectors = members(selected ?? ANY).map(each =>
    each.kind === 'runtime' ? each.selector : undefined
  );
  const known = selectors.flatMap(selector => selector ?? []);
  const names = page && known.length === selectors.length ? fieldNames(page, known) : undefined;
  if (!names) return { kind: 'object' };
  // Not there when it is not checked. The text is the visitor's: it can be a number for `calc`
  const field: Field = { optional: true, type: ANY };
  return { kind: 'object', fields: Object.fromEntries(names.map(name => [name, field])) };
}

export interface ElementFinding extends Place {
  readonly code: 'element-kind' | 'refused-value' | 'unknown-field';
  readonly message: string;
  readonly suggestions?: readonly string[];
}

/** What gets an element that it cannot work with, in the events and actions of `program` */
export function elementFindings(program: Program, page: PageElements): readonly ElementFinding[] {
  const findings = new Map<string, ElementFinding>();
  const found = (finding: ElementFinding) => {
    const { offset } = finding.node.$cstNode ?? {};
    findings.set(`${offset}:${finding.message}`, finding);
  };
  const isHere = (node: AstNode) => isIn(program, node);

  const check = ({ signature, call, selected, here }: ElementUse) => {
    const { element, systemName } = signature;
    if (!element) return checkMove(call, selected.selector, here);
    const [action] = here.scope.actions.slice(-1);
    const owner = `'${systemName}'${action ? ` in '${action.name}'` : ''}`;
    const { selector } = selected;
    const at = isHere(selected.at.node) ? selected.at : here.call && { node: here.call };
    if (!at) return;
    const other = misfit(page, selector, element.selector);
    if (other) {
      const needs = ELEMENT_KINDS[systemName] ?? element.selector;
      const message = `'${selector}' is ${other}, but ${owner} needs ${needs}`;
      found({ ...at, code: 'element-kind', message });
    } else if (systemName === 'validateForm') {
      checkRules(call, selector, here);
    }
  };

  /** An element cannot go into itself, or into what is inside it */
  const checkMove = (call: OperationCall, selector: string, here: Here) => {
    const written = call.args[0] && writtenAt(call.args[0], here.scope)?.expression;
    const target = written && typeOf(written);
    const moved = page.elementsOf(selector);
    if (!written || target?.kind !== 'literal' || typeof target.value !== 'string' || !moved)
      return;
    const parents = page.elementsOf(target.value);
    if (parents?.length !== 1) return;
    const [parent] = parents;
    if (!moved.some(each => each === parent || descendants(each).includes(parent))) return;
    const at = isHere(written) ? { node: written } : here.call && { node: here.call };
    if (!at) return;
    const where = moved.includes(parent) ? 'the element itself' : `inside '${selector}'`;
    const message = `'reparentElement' cannot move '${selector}' into '${target.value}', which is ${where}`;
    found({ ...at, code: 'refused-value', message });
  };

  const checkRules = (call: OperationCall, selector: string, here: Here) => {
    const rules = call.args[0] && writtenAt(call.args[0], here.scope)?.expression;
    const names = isObjectLiteral(rules) && fieldNames(page, [selector]);
    if (!names || !isObjectLiteral(rules)) return;
    for (const property of rules.properties) {
      const key = String(property.key);
      if (names.includes(key)) continue;
      const suggestions = findSimilar(key, names);
      const hint =
        suggestions.length > 0
          ? `. Did you mean: ${suggestions.join(', ')}?`
          : ` (it has: ${names.join(', ') || 'no fields'})`;
      const at = isHere(property) ? { node: property, property: 'key' } : undefined;
      const place = at ?? (here.call && { node: here.call });
      if (!place) continue;
      const message = `The form '${selector}' has no field '${key}'${hint}`;
      found({ ...place, code: 'unknown-field', message, suggestions });
    }
  };

  followElements(program, check);
  return [...findings.values()];
}

/** The names of the fields of the form that `call`, a `validateForm`, checks; undefined when that is not known */
export function formFieldsAt(
  program: Program,
  page: PageElements,
  call: OperationCall
): readonly string[] | undefined {
  const selectors = new Set<string>();
  followElements(program, use => {
    if (use.call === call) selectors.add(use.selected.selector);
  });
  return fieldNames(page, [...selectors]);
}

/** What the operations and controllers ask that get the element of the selector written at `offset` */
export function neededAt(program: Program, offset: number): readonly string[] {
  const needed = new Set<string>();
  followElements(program, ({ signature, selected: { at } }) => {
    const node = at.property
      ? GrammarUtils.findNodeForProperty(at.node.$cstNode, at.property)
      : at.node.$cstNode;
    if (!node || !signature.element || !isIn(program, at.node)) return;
    if (node.offset <= offset && offset <= node.end) needed.add(signature.element.selector);
  });
  return [...needed];
}
