/**
 * The steps of a program in the order in which they run (spec 071): each event and action from its
 * first step, into the actions that it calls, with what is selected there.
 */
import { type AstNode, AstUtils } from 'langium';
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
  isOperationCall,
  isSequenceBlock,
  isStaggerBlock,
  isTimeline,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type Program,
  type TimelineEvent,
  type WithStatement,
} from '../generated/ast.js';
import { ALWAYS, type Condition } from './conditions.js';
import { itemsOf } from './expression-types.js';
import { EVENT, type Scope, scopeOf, waysOf, writtenAt } from './follow.js';
import type { Place } from './misfits.js';
import { calledAction } from './parameter-uses.js';
import { receiverOf } from './signature-types.js';
import { textsOf } from './texts.js';

/** The text of a selector, and where it is written */
export interface Selected {
  readonly selector: string;
  readonly at: Place;
  /** `removeElement` took it out of the page */
  readonly isRemoved?: boolean;
}
/** What can be selected at a step; undefined: something that is not known */
type Selection = readonly (Selected | undefined)[];
const UNKNOWN: Selection = [undefined];

/** What an earlier step took out of the page: the element itself, or what was in it */
export interface Gone {
  readonly selector: string;
  readonly operation: string;
  readonly isItself: boolean;
}

/** What is known before or after a step */
interface Now {
  readonly selected: Selection;
  readonly gone: readonly Gone[];
}
const NOTHING: Now = { selected: [], gone: [] };

export interface Here {
  readonly scope: Scope;
  /** The steps of an end block: an endable action is ended there */
  readonly isEnd: boolean;
  /** The call in the program, for what is written in a library */
  readonly call?: AstNode;
  readonly facts: Condition;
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

/** They take out what is in the element; the last one unless it is told to add */
const EMPTYING: ReadonlySet<string> = new Set([
  'clearElement',
  'setElementText',
  'setElementContent',
]);
/** They can put an element back */
const CAN_PUT_BACK: ReadonlySet<string> = new Set([
  'reparentElement',
  'invokeObjectMethod',
  'customFunction',
]);

/** What is gone after `call`, on the elements that are selected there */
function goneAfter(call: OperationCall, name: string, { selected, gone }: Now): readonly Gone[] {
  if (CAN_PUT_BACK.has(name) || findHostOperation(name, call)) return [];
  const isItself = name === 'removeElement';
  const empties = EMPTYING.has(name) && (name !== 'setElementContent' || call.args.length === 1);
  const [only] = selected;
  // Of several it is not certain which one
  if ((!isItself && !empties) || selected.length !== 1 || !only) return gone;
  return [...gone, { selector: only.selector, operation: name, isItself }];
}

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
export interface Followed {
  readonly step: OperationCall | WithStatement;
  readonly now: Now;
  readonly here: Here;
}

const asksOfElement = (signature: OperationSignature | undefined): boolean =>
  signature?.element !== undefined || signature?.systemName === 'reparentElement';

export const isIn = (program: Program, node: AstNode) => AstUtils.findRootNode(node) === program;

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

  /** Gives what is gone after it: the selection of an action is its own */
  const followCall = (
    call: OperationCall,
    now: Now,
    here: Here,
    item?: Expression
  ): readonly Gone[] => {
    const action = calledAction(call);
    if (!action || here.scope.actions.includes(action) || !asks(action)) return now.gone;
    const isEndable = isEndableActionDefinition(action);
    const steps = isEndable
      ? here.isEnd
        ? action.endOperations
        : action.startOperations
      : action.operations;
    return follow(steps, now, {
      ...here,
      call: here.call ?? (isIn(program, call) ? call : undefined),
      scope: scopeOf(action, call, here.scope, item),
    }).gone;
  };

  const followOne = (step: OperationStatement, now: Now, here: Here): Now => {
    if (isWithStatement(step)) {
      onStep?.({ step, now, here });
      return follow(step.body, { ...now, selected: select(step.selector, here) }, here);
    }
    if (isInteractionStatement(step)) {
      return { ...now, selected: followInteraction(step, here) };
    }
    if (isIfStatement(step)) {
      const ways = waysOf(step, here.scope, here.facts).map(({ steps, facts }) =>
        follow(steps, now, { ...here, facts })
      );
      return {
        selected: ways.flatMap(({ selected }) => selected),
        gone: (ways[0] ?? now).gone.filter(each => ways.every(({ gone }) => gone.includes(each))),
      };
    }
    if (isForStatement(step)) {
      const once = [...now.selected, ...follow(step.body, now, here).selected];
      // What the first round selects is there in the second
      const again = follow(step.body, { ...now, selected: once }, here);
      return { ...now, selected: [...once, ...again.selected] };
    }
    if (!isOperationCall(step)) return now;
    onStep?.({ step, now, here });
    if (calledAction(step)) return { ...now, gone: followCall(step, now, here) };
    const receiver = receiverOf(step);
    if (!receiver) return now;
    const { signature, from } = receiver;
    if (asksOfElement(signature)) {
      for (const selected of now.selected) {
        if (selected) onUse({ signature, call: step, selected, here });
      }
    }
    if (from > 0) return now;
    const { systemName } = signature;
    if (systemName === 'selectElement') return { ...now, selected: select(step.args[0], here) };
    const isUnknown = CAN_SELECT.has(systemName) || findHostOperation(systemName, step);
    const isRemoved = systemName === 'removeElement';
    return {
      gone: goneAfter(step, systemName, now),
      selected: isUnknown
        ? UNKNOWN
        : isRemoved
          ? now.selected.map(each => each && { ...each, isRemoved })
          : now.selected,
    };
  };

  /** What it runs starts later, without the selection */
  const followInteraction = (step: InteractionStatement, here: Here): Selection => {
    if (step.verb === 'run' && step.call) followCall(step.call, NOTHING, { ...here, isEnd: false });
    const at = { node: step, property: 'selector' };
    return step.selector === undefined ? UNKNOWN : [{ selector: step.selector, at }];
  };

  const follow = (steps: readonly OperationStatement[], before: Now, here: Here): Now => {
    const { selected, gone } = steps.reduce((now, step) => followOne(step, now, here), before);
    const isSame = (a: Selected | undefined, b: Selected | undefined) =>
      a?.at.node === b?.at.node && a?.isRemoved === b?.isRemoved;
    const once = selected.filter(
      (each, index) => selected.findIndex(other => isSame(each, other)) === index
    );
    return { selected: once, gone };
  };

  const start = ({ steps, isEnd }: Entry, selected: Selection = []) =>
    follow(steps, { selected, gone: [] }, { scope: EVENT, isEnd, facts: ALWAYS });

  for (const statement of program.statements) {
    if (isActionDefinition(statement) && asks(statement)) {
      // What is written in an action itself is found here, also when nothing calls it
      const here = { scope: { ...EVENT, actions: [statement] }, facts: ALWAYS };
      const before = { ...NOTHING, selected: UNKNOWN };
      if (isEndableActionDefinition(statement)) {
        follow(statement.startOperations, before, { ...here, isEnd: false });
        follow(statement.endOperations, before, { ...here, isEnd: true });
      } else follow(statement.operations, before, { ...here, isEnd: false });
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
          followCall(event.actionCall, NOTHING, { scope: EVENT, isEnd, facts: ALWAYS }, value);
        }
      }
    }
  }
}
