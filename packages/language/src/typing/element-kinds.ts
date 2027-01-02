/**
 * Whether the element that an operation or controller gets is one that it can work with (spec 071):
 * `selectElement("#a") getFormData()` throws when `#a` is a `<div>`. Each event and action is
 * followed from its first step, into the actions that it calls, with the selector that was used last.
 */
import { DomUtils } from 'htmlparser2';
import { type AstNode, GrammarUtils } from 'langium';
import {
  isObjectLiteral,
  isOperationCall,
  isStringLiteral,
  type OperationCall,
  type Program,
} from '../generated/ast.js';
import { descendants, type Element, matches } from '../html/markup.js';
import type { PageElements } from '../html/page-elements.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { getInteractionStatements } from '../utils/program-helpers.js';
import { findSimilar } from '../utils/similar-names.js';
import { typeOf } from './expression-types.js';
import { writtenAt } from './follow.js';
import {
  type ElementUse,
  type Followed,
  followElements,
  type Here,
  isIn,
} from './follow-elements.js';
import type { Place } from './misfits.js';
import { textsOf } from './texts.js';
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

// --- Events -----------------------------------------------------------------------

/** What an event comes from, and how an author calls that. `:has`: it comes up from a child */
const EVENT_SOURCES: readonly (readonly [RegExp, string, string])[] = [
  [
    /^(?:input|beforeinput|change)$/,
    'input, select, textarea, [contenteditable], :has(input), :has(select), :has(textarea), :has([contenteditable])',
    'a form field, or an element with one in it',
  ],
  [/^(?:submit|reset|formdata)$/, 'form, :has(form)', 'a <form>, or an element with one in it'],
  [
    /^(?:play|playing|pause|ended|timeupdate|seeking|seeked|volumechange|waiting|canplay)$/,
    'video, audio',
    'a <video> or <audio> itself',
  ],
  [
    /^(?:load|error)$/,
    'img, iframe, script, link, style, object, embed, image, video, audio, source, track, body',
    'what loads a file, such as an <img>',
  ],
  [/^toggle$/, 'details, dialog, [popover]', 'a <details>, or an element with popover, itself'],
];

/** Why the elements of `selector` never get `event` */
function eventProblem(page: PageElements, event: string, selector: string): string | undefined {
  const [, needed, words] = EVENT_SOURCES.find(([names]) => names.test(event)) ?? [];
  if (!needed) return undefined;
  const other = misfit(page, selector, needed);
  const hasCustom = page
    .elementsOf(selector)
    ?.some(element => descendants(element).some(({ name }) => name.includes('-')));
  return other && !hasCustom
    ? `'${selector}' is ${other}, and never gets the event '${event}': that comes from ${words}`
    : undefined;
}

// --- Fields -----------------------------------------------------------------------

const FIELDS: ReadonlySet<string> = new Set(['input', 'select', 'textarea']);

/** The fields with a name in the forms that the selectors match; undefined when there can be more */
function fieldsOf(
  page: PageElements,
  selectors: readonly string[]
): readonly Element[] | undefined {
  const forms = selectors.map(page.elementsOf);
  if (forms.length === 0 || forms.some(elements => !elements)) return undefined;
  const elements = forms.flatMap(each => each ?? []);
  if (elements.some(({ name }) => name !== 'form')) return undefined;
  if (['input', 'select', 'textarea', 'name'].some(page.canCreate)) return undefined;
  const linked = page.layout.elements.filter(({ attribs }) =>
    elements.some(form => attribs.form !== undefined && attribs.form === form.attribs.id)
  );
  return [...new Set([...elements.flatMap(descendants), ...linked])].filter(
    ({ name, attribs }) => FIELDS.has(name) && attribs.name
  );
}

function fieldNames(page: PageElements, selectors: readonly string[]): string[] | undefined {
  const fields = fieldsOf(page, selectors);
  return fields && [...new Set(fields.map(({ attribs }) => attribs.name))];
}

const CHECKED: ReadonlySet<string> = new Set(['checkbox', 'radio']);
const isChecked = ({ name, attribs }: Element): boolean =>
  name === 'input' && CHECKED.has(attribs.type?.toLowerCase());

/** The values of the options of a `<select>`; undefined when there can be others */
function optionsOf(page: PageElements, select: Element): readonly string[] | undefined {
  if (['option', 'value'].some(page.canCreate)) return undefined;
  return descendants(select)
    .filter(({ name }) => name === 'option')
    .map(
      option => option.attribs.value ?? DomUtils.textContent(option).trim().replace(/\s+/g, ' ')
    );
}

/** What the fields with one name give: texts, also for a checkbox (`on`), and a list for several */
function fieldType(page: PageElements, fields: readonly Element[]): Type {
  const [field] = fields;
  if (fields.length > 1 && !fields.every(({ attribs }) => attribs.type === 'radio')) return ANY;
  if (fields.every(isChecked)) {
    const isSet = page.canCreate('value');
    return { kind: 'any', texts: isSet || fields.map(({ attribs }) => attribs.value ?? 'on') };
  }
  if (field.name !== 'select') return { kind: 'any', texts: true };
  if (field.attribs.multiple !== undefined) return ANY;
  return { kind: 'any', texts: optionsOf(page, field) ?? true };
}

/** What `getFormData` gives for the form that `selected` is */
export function formDataType(page: PageElements | undefined, selected: Type | undefined): Type {
  const selectors = members(selected ?? ANY).map(each =>
    each.kind === 'runtime' ? each.selector : undefined
  );
  const known = selectors.flatMap(selector => selector ?? []);
  const found = page && known.length === selectors.length ? fieldsOf(page, known) : undefined;
  if (!page || !found) return { kind: 'object' };
  const names = new Set(found.map(({ attribs }) => attribs.name));
  const fields = [...names].map((name): [string, Field] => [
    name,
    // Not there when it is not checked
    {
      optional: true,
      type: fieldType(
        page,
        found.filter(({ attribs }) => attribs.name === name)
      ),
    },
  ]);
  return { kind: 'object', fields: Object.fromEntries(fields) };
}

/** Why `field` does nothing with `value`; undefined when it can take it */
function refusedByField(
  page: PageElements,
  field: Element,
  value: string | number | boolean
): { readonly reason: string; readonly suggestions: readonly string[] } | undefined {
  const type = field.attribs.type?.toLowerCase();
  if (isChecked(field)) {
    const own = field.attribs.value ?? 'on';
    return typeof value === 'boolean' || `${value}` === own || page.canCreate('value')
      ? undefined
      : {
          reason: `a ${type} takes true or false, or its own value "${own}", and is unchecked by another`,
          suggestions: [],
        };
  }
  if (field.name === 'select') {
    const options = optionsOf(page, field);
    if (!options || options.includes(`${value}`)) return undefined;
    const suggestions = findSimilar(`${value}`, options);
    const reason =
      suggestions.length > 0
        ? `there is no such option. Did you mean: ${suggestions.join(', ')}?`
        : `its options are ${options.map(option => JSON.stringify(option)).join(', ') || 'none'}`;
    return { reason, suggestions };
  }
  const isNumeric = field.name === 'input' && (type === 'number' || type === 'range');
  return isNumeric && Number.isNaN(Number(value))
    ? { reason: `an <input type="${type}"> only takes a number`, suggestions: [] }
    : undefined;
}

export interface ElementFinding extends Place {
  readonly code: 'element-kind' | 'event-not-from-element' | 'refused-value' | 'unknown-field';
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
    } else if (systemName === 'setFormValue') {
      checkValue(call, selector, here);
    }
  };

  /** A value that the field does not take, so that it is empty afterwards */
  const checkValue = (call: OperationCall, selector: string, here: Here) => {
    const written = call.args[0] && writtenAt(call.args[0], here.scope)?.expression;
    const value = written && typeOf(written);
    const fields = page.elementsOf(selector);
    if (!written || value?.kind !== 'literal' || value.value === '' || !fields?.length) return;
    const problems = fields.map(field => refusedByField(page, field, value.value));
    const [problem] = problems;
    if (!problem || problems.includes(undefined)) return;
    const at = isHere(written) ? { node: written } : here.call && { node: here.call };
    if (!at) return;
    const { reason, suggestions } = problem;
    const message = `'setFormValue' cannot give '${selector}' the value ${JSON.stringify(value.value)}: ${reason}`;
    found({ ...at, code: 'refused-value', message, suggestions });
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

  /** An event that the element never gets */
  const checkEvent = (event: string, selector: string, at: Place | undefined) => {
    const message = at && eventProblem(page, event, selector);
    if (message) found({ ...at, code: 'event-not-from-element', message });
  };
  for (const node of getInteractionStatements(program)) {
    if (node.event && node.selector) {
      checkEvent(node.event, node.selector, { node, property: 'event' });
    }
  }
  const checkListener = ({ step, now: { selected }, here }: Followed) => {
    if (!isOperationCall(step) || getOperationCallName(step) !== 'addController') return;
    const [controller, event] = step.args;
    const [only] = selected;
    if (!isStringLiteral(controller) || controller.value !== 'DOMEventListenerController') return;
    if (!event || !only || selected.length !== 1) return;
    for (const { text, isOpen, at } of textsOf(event, here.scope)) {
      const node = [at, event, here.call].find(each => each && isHere(each));
      if (!isOpen) checkEvent(text, only.selector, node && { node });
    }
  };

  followElements(program, check, checkListener);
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
