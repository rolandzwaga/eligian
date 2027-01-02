/**
 * What an earlier step of the same block makes impossible, or what no step does at all (spec 072,
 * phase 6): an element that `removeElement` took away, a controller that is nowhere added, an
 * attribute that the element does not have.
 */
import { type AstNode, AstUtils } from 'langium';
import {
  type ActionDefinition,
  type Expression,
  isExtensionsImport,
  isInteractionStatement,
  isOperationCall,
  isStringLiteral,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type Program,
} from '../generated/ast.js';
import { descendants } from '../html/markup.js';
import type { PageElements } from '../html/page-elements.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { findSimilar } from '../utils/similar-names.js';
import { itemsOf } from './expression-types.js';
import { type Followed, followElements, type Gone, isIn } from './follow-elements.js';
import type { Place } from './misfits.js';
import { calledAction } from './parameter-uses.js';
import { textsOf } from './texts.js';

export interface StepFinding extends Place {
  readonly code:
    | 'element-gone'
    | 'controller-not-added'
    | 'controller-added-twice'
    | 'unknown-field';
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly suggestions?: readonly string[];
}

/** They only matter for an element that is in the page */
const IN_PAGE: ReadonlySet<string> = new Set([
  ...['addClass', 'removeClass', 'toggleClass', 'setStyle', 'toggleElement', 'setFocus'],
  ...['animate', 'animateWithClass', 'tween', 'scrollToElement', 'isElementInViewport'],
  ...['setElementContent', 'setElementText', 'clearElement', 'getElementDimensions'],
  ...['addController', 'addControllerToElement', 'removeElement'],
]);

/** What an earlier step took away, when it is everything that `selector` matches */
function tookAway(page: PageElements, selector: string, gone: readonly Gone[]): Gone | undefined {
  if (gone.length === 0) return undefined;
  const elements = page.elementsOf(selector);
  return (
    elements &&
    gone.find(({ selector: taken, isItself }) => {
      const from = page.certainElementsOf(taken) ?? [];
      const away = new Set(
        from.flatMap(each => [...(isItself ? [each] : []), ...descendants(each)])
      );
      return elements.every(element => away.has(element));
    })
  );
}

/** What the steps before it make impossible, in the events and actions of `program` */
export function earlierStepFindings(program: Program, page: PageElements): readonly StepFinding[] {
  const findings = new Map<string, StepFinding>();

  const check = ({ step, now, here }: Followed): void => {
    const found = (node: AstNode, finding: Pick<StepFinding, 'code' | 'severity' | 'message'>) => {
      const at = isIn(program, node) ? node : here.call;
      if (at) findings.set(`${at.$cstNode?.offset}:${finding.message}`, { ...finding, node: at });
    };
    const select = (selector: Expression | undefined) => {
      for (const { text, isOpen } of selector ? textsOf(selector, here.scope) : []) {
        const taken = isOpen ? undefined : tookAway(page, text, now.gone);
        if (!taken) continue;
        const what = taken.isItself
          ? `'${taken.operation}' took it out of the page`
          : `'${taken.operation}' took everything out of '${taken.selector}'`;
        const message = `'${text}' is no longer in the page: ${what} earlier in this block`;
        found(step, { code: 'element-gone', severity: 'error', message });
      }
    };

    if (isWithStatement(step)) select(step.selector);
    if (isWithStatement(step) || calledAction(step)) return;
    const name = getOperationCallName(step);
    if (name === 'selectElement') {
      // Inside the selected element: that is another question
      if (step.args.length === 1) select(step.args[0]);
      return;
    }
    const { selected } = now;
    if (IN_PAGE.has(name) && selected.length > 0 && selected.every(each => each?.isRemoved)) {
      const message = `'${name}' does nothing that can be seen: 'removeElement' took '${selected[0]?.selector}' out of the page earlier in this block`;
      found(step, { code: 'element-gone', severity: 'warning', message });
    }
    if (name === 'getAttributesFromElement') checkAttributes(step, selected, found);
  };

  /** An attribute that no selected element has, and that nothing sets */
  const checkAttributes = (
    step: OperationCall,
    selected: Followed['now']['selected'],
    found: (node: AstNode, finding: Omit<StepFinding, 'node'>) => void
  ) => {
    const elements = selected.map(each => each && page.elementsOf(each.selector));
    if (elements.length === 0 || elements.includes(undefined)) return;
    const names = new Set(
      elements.flatMap(each => (each ?? []).flatMap(({ attribs }) => Object.keys(attribs)))
    );
    for (const { value, node } of step.args[0] ? itemsOf(step.args[0]) : []) {
      if (!isStringLiteral(value)) continue;
      const name = value.value;
      if (names.has(name) || name === 'value' || page.canSet(name)) continue;
      const suggestions = findSimilar(name, names);
      const hint =
        suggestions.length > 0
          ? `. Did you mean: ${suggestions.join(', ')}?`
          : ` (it has: ${[...names].join(', ') || 'no attributes'})`;
      const message = `'${selected[0]?.selector}' has no attribute '${name}'${hint}`;
      found(node, { code: 'unknown-field', severity: 'warning', message, suggestions });
    }
  };

  followElements(program, () => {}, check);
  return [...findings.values()];
}

// --- Controllers ------------------------------------------------------------------

const TAKES: ReadonlySet<string> = new Set([
  'getControllerFromElement',
  'removeControllerFromElement',
]);
const GIVES: ReadonlySet<string> = new Set(['addController', 'getControllerInstance']);

/** `removeControllerFromElement("LabelController")` when nothing adds one */
function notAdded(
  program: Program,
  libraryActions: readonly ActionDefinition[]
): readonly StepFinding[] {
  const nodes = [program, ...libraryActions].flatMap(each => AstUtils.streamAst(each).toArray());
  const calls = nodes.filter(isOperationCall);
  const added = calls.filter(call => GIVES.has(getOperationCallName(call)));
  const names = added.map(({ args: [name] }) => (isStringLiteral(name) ? name.value : undefined));
  if (names.includes(undefined)) return [];
  const known = new Set(names.flatMap(name => name ?? []));
  for (const { keys } of nodes.filter(isInteractionStatement)) {
    known.add(keys === undefined ? 'DOMEventListenerController' : 'KeyboardController');
  }
  return calls.flatMap(call => {
    const [name] = call.args;
    if (
      !isIn(program, call) ||
      !TAKES.has(getOperationCallName(call)) ||
      !isStringLiteral(name) ||
      known.has(name.value)
    ) {
      return [];
    }
    const suggestions = findSimilar(name.value, known);
    const hint =
      suggestions.length > 0
        ? `. Did you mean: ${suggestions.join(', ')}?`
        : `. Add it with addController("${name.value}", …)`;
    const message = `Nothing in this program adds a '${name.value}' to an element${hint}`;
    return [
      { code: 'controller-not-added', severity: 'error', node: name, message, suggestions },
    ] as const;
  });
}

/** They leave the selected element as it is, and its controllers */
const BETWEEN: ReadonlySet<string> = new Set([
  ...['addClass', 'removeClass', 'toggleClass', 'setStyle', 'setElementAttributes', 'log', 'wait'],
  ...['addController', 'animate', 'animateWithClass'],
]);

/** The same controller with the same settings twice on one element, in one list of steps */
function twiceAdded(steps: readonly OperationStatement[]): readonly StepFinding[] {
  const seen = new Set<string>();
  return steps.flatMap((step): readonly StepFinding[] => {
    const isController = isOperationCall(step) && getOperationCallName(step) === 'addController';
    if (!isController) {
      const isBetween =
        isInteractionStatement(step) ||
        (isOperationCall(step) && !calledAction(step) && BETWEEN.has(getOperationCallName(step)));
      if (!isBetween || isInteractionStatement(step)) seen.clear();
      return [];
    }
    const text = step.args.map(each => each.$cstNode?.text).join(',');
    if (!seen.has(text)) {
      seen.add(text);
      return [];
    }
    const message = `This controller is already on the element, with the same settings: it does everything twice`;
    return [{ code: 'controller-added-twice', severity: 'warning', node: step, message }];
  });
}

/** What is wrong with the controllers that `program` adds, and takes from an element */
export function controllerFindings(
  program: Program,
  libraryActions: readonly ActionDefinition[]
): readonly StepFinding[] {
  const lists = new Set(
    AstUtils.streamAst(program)
      .filter(isOperationCall)
      .filter(call => getOperationCallName(call) === 'addController')
      .map(({ $container, $containerProperty }) =>
        Reflect.get($container, $containerProperty ?? '')
      )
      .filter(Array.isArray)
  );
  // The code of a host module can add any controller
  const hasHost = program.statements.some(isExtensionsImport);
  return [
    ...(hasHost ? [] : notAdded(program, libraryActions)),
    ...[...lists].flatMap(list => twiceAdded(list as readonly OperationStatement[])),
  ];
}
