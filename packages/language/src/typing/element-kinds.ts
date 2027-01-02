/**
 * Whether the element that an operation or controller gets is one that it can work with (spec 071):
 * `selectElement("#a") getFormData()` throws when `#a` is a `<div>`. Each event and action is
 * followed from its first step, into the actions that it calls, with the selector that was used last.
 */
import { type AstNode, AstUtils, GrammarUtils } from 'langium';
import { findHostOperation } from '../compiler/operations/host-operations.js';
import type { OperationSignature } from '../compiler/operations/types.js';
import {
  type ActionDefinition,
  type Expression,
  type InteractionStatement,
  isActionDefinition,
  isEndableActionDefinition,
  isEventActionDefinition,
  isForStatement,
  isIfStatement,
  isInitBlock,
  isInlineEndableAction,
  isInteractionStatement,
  isObjectLiteral,
  isOperationCall,
  isSequenceBlock,
  isStaggerBlock,
  isStringLiteral,
  isTimeline,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type Program,
  type TimelineEvent,
  type WithStatement,
} from '../generated/ast.js';
import { descendants, type Element, matches } from '../html/markup.js';
import type { PageElements } from '../html/page-elements.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { findSimilar } from '../utils/similar-names.js';
import { ALWAYS, type Condition } from './conditions.js';
import { itemsOf, typeOf } from './expression-types.js';
import { EVENT, type Scope, scopeOf, waysOf, writtenAt } from './follow.js';
import type { Place } from './misfits.js';
import { argumentTextKind, calledAction } from './parameter-uses.js';
import { receiverOf } from './signature-types.js';
import { type KnownText, textsOf } from './texts.js';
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

// --- Following the program --------------------------------------------------------

/** The text of a selector, and where it is written */
interface Selected {
  readonly selector: string;
  readonly at: Place;
}
/** What can be selected at a step; undefined: something that is not known */
type Selection = readonly (Selected | undefined)[];
const UNKNOWN: Selection = [undefined];

interface Here {
  readonly scope: Scope;
  /** The steps of an end block: an endable action is ended there */
  readonly isEnd: boolean;
  /** The call in the program, for what is written in a library */
  readonly call?: AstNode;
  readonly facts: Condition;
}

export interface ElementFinding extends Place {
  readonly code: 'element-kind' | 'refused-value' | 'unknown-field';
  readonly message: string;
  readonly suggestions?: readonly string[];
}

/** They can put another element in `$operationdata.selectedElement` */
const CAN_SELECT: ReadonlySet<string> = new Set([
  'setOperationData',
  'evaluate',
  'setData',
  'clearOperationData',
  'removePropertiesFromOperationData',
  'addGlobalsToOperation',
  'customFunction',
]);

/** Every list of steps that the engine or a visitor starts, in `event` */
interface Entry {
  readonly steps: readonly OperationStatement[];
  readonly isEnd: boolean;
}

function entriesOf(event: TimelineEvent): readonly Entry[] {
  const both = (
    start: readonly OperationStatement[],
    end: readonly OperationStatement[]
  ): readonly Entry[] => [
    { steps: start, isEnd: false },
    { steps: end, isEnd: true },
  ];
  if (isSequenceBlock(event)) {
    return event.items.flatMap(({ actionCall, startOps, endOps }) =>
      actionCall
        ? [...both(event.prelude, event.postlude), ...both([actionCall], [actionCall])]
        : both([...event.prelude, ...startOps], [...endOps, ...event.postlude])
    );
  }
  if (isStaggerBlock(event)) return both(event.startOps, event.endOps);
  const { action } = event;
  if (isInlineEndableAction(action)) return both(action.startOperations, action.endOperations);
  return action ? both([action], [action]) : [];
}

/** An operation or controller that asks something of its element, and one it can get */
export interface ElementUse {
  readonly signature: OperationSignature;
  readonly call: OperationCall;
  readonly selected: Selected;
  readonly here: Here;
}

/** A call or a `with` that is followed, and what is selected there */
interface Followed {
  readonly step: OperationCall | WithStatement;
  readonly now: Selection;
  readonly here: Here;
}

const asksOfElement = (signature: OperationSignature | undefined): boolean =>
  signature?.element !== undefined || signature?.systemName === 'reparentElement';

const isIn = (program: Program, node: AstNode) => AstUtils.findRootNode(node) === program;

/** Every element that is used in the events and actions of `program`, with each way it is selected */
export function followElements(
  program: Program,
  onUse: (use: ElementUse) => void,
  onStep?: (followed: Followed) => void
): void {
  /** What has to be known of an action before it is worth to follow it */
  const asking = new Map<ActionDefinition, boolean>();
  const asks = (action: ActionDefinition): boolean => {
    if (onStep) return true;
    const known = asking.get(action);
    if (known !== undefined) return known;
    asking.set(action, false);
    const answer = AstUtils.streamAllContents(action)
      .filter(isOperationCall)
      .some(call => {
        const callee = calledAction(call);
        return callee ? asks(callee) : asksOfElement(receiverOf(call)?.signature);
      });
    asking.set(action, answer);
    return answer;
  };

  const select = (expression: Expression | undefined, { scope }: Here): Selection => {
    const written = expression && writtenAt(expression, scope);
    if (!written) return UNKNOWN;
    return textsOf(expression, scope).map(({ text, isOpen, at }) =>
      isOpen ? undefined : { selector: text, at: { node: at ?? written.expression } }
    );
  };

  const followCall = (call: OperationCall, now: Selection, here: Here, item?: Expression): void => {
    const action = calledAction(call);
    if (!action || here.scope.actions.includes(action) || !asks(action)) return;
    const isEndable = isEndableActionDefinition(action);
    const steps = isEndable
      ? here.isEnd
        ? action.endOperations
        : action.startOperations
      : action.operations;
    follow(steps, now, {
      ...here,
      call: here.call ?? (isIn(program, call) ? call : undefined),
      scope: scopeOf(action, call, here.scope, item),
    });
  };

  const followOne = (step: OperationStatement, now: Selection, here: Here): Selection => {
    if (isWithStatement(step)) {
      onStep?.({ step, now, here });
      return follow(step.body, select(step.selector, here), here);
    }
    if (isInteractionStatement(step)) return followInteraction(step, here);
    if (isIfStatement(step)) {
      return waysOf(step, here.scope, here.facts).flatMap(({ steps, facts }) =>
        follow(steps, now, { ...here, facts })
      );
    }
    if (isForStatement(step)) {
      const once = [...now, ...follow(step.body, now, here)];
      // What the first round selects is there in the second
      return [...once, ...follow(step.body, once, here)];
    }
    if (!isOperationCall(step)) return now;
    onStep?.({ step, now, here });
    if (calledAction(step)) {
      followCall(step, now, here);
      return now;
    }
    const receiver = receiverOf(step);
    if (!receiver) return now;
    const { signature, from } = receiver;
    if (asksOfElement(signature)) {
      for (const selected of now) if (selected) onUse({ signature, call: step, selected, here });
    }
    if (from > 0) return now;
    if (signature.systemName === 'selectElement') return select(step.args[0], here);
    const { systemName } = signature;
    return CAN_SELECT.has(systemName) || findHostOperation(systemName, step) ? UNKNOWN : now;
  };

  /** What it runs starts later, without the selection */
  const followInteraction = (step: InteractionStatement, here: Here): Selection => {
    if (step.verb === 'run' && step.call) followCall(step.call, [], { ...here, isEnd: false });
    const at = { node: step, property: 'selector' };
    return step.selector === undefined ? UNKNOWN : [{ selector: step.selector, at }];
  };

  const follow = (
    steps: readonly OperationStatement[],
    before: Selection,
    here: Here
  ): Selection => {
    const after = steps.reduce((now, step) => followOne(step, now, here), before);
    return [...new Map(after.map(each => [each?.at.node, each])).values()];
  };

  const start = ({ steps, isEnd }: Entry, before: Selection = []) =>
    follow(steps, before, { scope: EVENT, isEnd, facts: ALWAYS });

  for (const statement of program.statements) {
    if (isActionDefinition(statement) && asks(statement)) {
      // What is written in an action itself is found here, also when nothing calls it
      const here = { scope: { ...EVENT, actions: [statement] }, facts: ALWAYS };
      if (isEndableActionDefinition(statement)) {
        follow(statement.startOperations, UNKNOWN, { ...here, isEnd: false });
        follow(statement.endOperations, UNKNOWN, { ...here, isEnd: true });
      } else follow(statement.operations, UNKNOWN, { ...here, isEnd: false });
    }
    if (isEventActionDefinition(statement)) start({ steps: statement.operations, isEnd: false });
    if (isInitBlock(statement)) {
      start({ steps: statement.startOperations, isEnd: false });
      start({ steps: statement.endOperations, isEnd: true });
    }
    if (!isTimeline(statement)) continue;
    for (const { kind, operations } of statement.lifecycle) {
      start({ steps: operations, isEnd: kind === 'leave' });
    }
    for (const event of statement.events) {
      const target =
        !isSequenceBlock(event) && !isStaggerBlock(event) && event.target !== undefined
          ? [{ selector: event.target, at: { node: event, property: 'target' } }]
          : [];
      for (const entry of entriesOf(event)) start(entry, target);
      if (!isStaggerBlock(event) || !event.actionCall) continue;
      for (const { value } of itemsOf(event.items)) {
        for (const isEnd of [false, true]) {
          followCall(event.actionCall, [], { scope: EVENT, isEnd, facts: ALWAYS }, value);
        }
      }
    }
  }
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

// --- Selectors and class names that are put together --------------------------------

/** A selector or class name that is known where a call is followed, but not written as it is */
export interface ComputedName extends Omit<KnownText, 'at'> {
  readonly role: 'selector' | 'className';
  readonly node: AstNode;
  /** The selectors of the element that it is looked for in: `selectElement(".card", true)` */
  readonly roots?: readonly string[];
}

const isTrue = (expression: Expression | undefined): boolean =>
  expression !== undefined && textsOf(expression, EVENT).every(({ text }) => text === 'true');

/** `selectElement("#card-" + n)` for each value that `n` has, and the same for class names */
export function computedNames(program: Program): readonly ComputedName[] {
  const found: ComputedName[] = [];
  followElements(
    program,
    () => {},
    ({ step, now, here }) => {
      const name = (
        argument: Expression,
        role: ComputedName['role'],
        roots: readonly string[] = []
      ) => {
        for (const { at, ...text } of textsOf(argument, here.scope)) {
          // What a library says itself is checked where it is imported
          if (at && !isIn(program, at) && roots.length === 0) continue;
          const node = at && isIn(program, at) ? at : argument;
          const place = isIn(program, node) ? node : here.call;
          if (place) found.push({ ...text, role, node: place, ...(roots.length > 0 && { roots }) });
        }
      };
      if (isWithStatement(step)) {
        if (!isStringLiteral(step.selector)) name(step.selector, 'selector');
        return;
      }
      if (calledAction(step)) return;
      const call = step;
      const isInRoot = getOperationCallName(call) === 'selectElement' && isTrue(call.args[1]);
      const roots =
        isInRoot && !now.includes(undefined) ? now.map(each => each?.selector ?? '') : [];
      call.args.forEach((argument, index) => {
        const role = argumentTextKind(call, index);
        if (role !== 'selector' && role !== 'className') return;
        const isWritten = isStringLiteral(argument);
        if (isWritten && roots.length === 0) return; // `cssStringsOf` has it
        name(argument, role, roots);
      });
    }
  );
  return found;
}
