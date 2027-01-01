/**
 * The operation lists the engine runs on its own (on a seek, a deep link or at
 * init), over the AST (spec 061 phase 2, FR-029): Eligius' `findAutomaticLists`,
 * which `eligius/lint` uses for W331, so a warning can sit on the source of every
 * call it would report. Pure, no state.
 */
import { type AstNode, AstUtils } from 'langium';
import { getOperationSignature } from '../compiler/operations/index.js';
import {
  type ActionDefinition,
  type Expression,
  isEndableActionDefinition,
  isInlineEndableAction,
  isInteractionStatement,
  isOperationCall,
  isSequenceBlock,
  isStaggerBlock,
  type OperationCall,
  type Program,
  type TimelineEvent,
} from '../generated/ast.js';
import { constantString } from '../validators/route-references.js';
import { eventLoopEnds } from './event-loop-ends.js';
import { getOperationCallName } from './operation-call-utils.js';
import { getEventActions, getInitBlocks, getTimelines, listenedEvent } from './program-helpers.js';

/** Resolves an action called by name from the document of `context` (local, imported, alias-aware). */
export type ActionLookup = (name: string, context: AstNode) => ActionDefinition | undefined;

/**
 * The engine events that fire on every seek or deep link (Eligius' `EVENT_REASONS`),
 * each with where the navigation is, for the message. `timeline-complete` and
 * `timeline-restart` are not among them: they fire only when playback reaches the end,
 * so navigating from them is the documented way to chain chapters.
 */
export const RERUN_EVENTS: ReadonlyMap<string, string> = new Map(
  [
    'timeline-time',
    'timeline-route-change',
    'timeline-current-timeline-change',
    'timeline-firstframe',
  ].map(name => [name, `an event action on ${name}`])
);

/** One compiled operation list: its statements in order, and whether it is an end list. */
interface OperationList {
  readonly statements: readonly AstNode[];
  readonly isEnd: boolean;
}

/** A list to walk, with where the walk started, for the message. */
interface AutomaticList extends OperationList {
  readonly reason: string;
}

/**
 * Every `navigateToRoute` call the engine would run on its own, with the reason
 * of the root its walk started from (the first one, when several reach it).
 * Calls in library actions the program reaches are included.
 */
export function automaticNavigations(
  program: Program,
  lookup: ActionLookup
): ReadonlyMap<OperationCall, string> {
  const navigations = new Map<OperationCall, string>();
  const eventActions = getEventActions(program);
  const queue = rootLists(program, lookup);
  const visited = new Set<readonly AstNode[]>();

  // The list of an action or event action is one AST array, so its identity stops cycles
  const follow = (list: OperationList, reason: string): void => {
    if (visited.has(list.statements)) return;
    visited.add(list.statements);
    queue.push({ ...list, reason });
  };

  // An array iterates the lists added while it is iterated
  for (const { statements, isEnd, reason } of queue) {
    const calls = operationCalls(statements);
    calls.forEach((call, index) => {
      const name = getOperationCallName(call);
      const action = lookup(name, call);
      if (action) {
        follow(actionList(action, isEnd), reason);
      } else if (name === 'navigateToRoute') {
        if (!navigations.has(call)) navigations.set(call, reason);
      } else if (name === 'requestAction') {
        const requested = constantString(argumentOf(call, 'systemName'));
        const run = runOperation(calls, index + 1, lookup);
        if (requested === undefined || run === undefined) return;
        // A literal name is one of the compiled configuration: the program's, also in a library
        const target = lookup(requested, program);
        if (run === 'startAction') {
          if (target) follow(actionList(target, false), reason);
          for (const { name, operations } of eventActions) {
            if (name === requested) follow({ statements: operations, isEnd: false }, reason);
          }
        } else if (isEndableActionDefinition(target)) {
          follow(actionList(target, true), reason);
        }
      } else if (name === 'broadcastEvent') {
        const eventName = constantString(argumentOf(call, 'eventName'));
        const topic = argumentOf(call, 'eventTopic');
        const eventTopic = constantString(topic);
        // A topic only known at runtime can be any
        if (eventName === undefined || (topic && eventTopic === undefined)) return;
        for (const target of eventActions) {
          const listened = listenedEvent(target);
          // An empty topic is no topic, as in the eventbus
          if (listened.name === eventName && (listened.topic || '') === (eventTopic || '')) {
            follow({ statements: target.operations, isEnd: false }, reason);
          }
        }
      }
    });
  }
  return navigations;
}

/** The lists the engine runs on its own: timeline events, lifecycle blocks, init, engine events. */
function rootLists(program: Program, lookup: ActionLookup): AutomaticList[] {
  const lists: AutomaticList[] = [];
  const add = (statements: readonly AstNode[], isEnd: boolean, reason: string): void => {
    lists.push({ statements, isEnd, reason });
  };

  for (const timeline of getTimelines(program)) {
    for (const event of timeline.events) {
      for (const { start, end } of eventLists(event, lookup)) {
        add(start, false, 'a timeline event');
        add(end, true, 'a timeline event');
      }
    }
    for (const block of timeline.lifecycle) {
      add(block.operations, block.kind === 'leave', `an 'on ${block.kind}' block`);
    }
  }
  for (const block of getInitBlocks(program)) {
    add(block.startOperations, false, "an 'init' block");
    add(block.endOperations, true, "an 'init' block");
  }
  for (const action of getEventActions(program)) {
    const reason = RERUN_EVENTS.get(action.eventName ?? '');
    if (reason !== undefined) add(action.operations, false, reason);
  }
  return lists;
}

/** The start and end list of each timeline action the compiler emits for `event`. */
function eventLists(
  event: TimelineEvent,
  lookup: ActionLookup
): { start: readonly AstNode[]; end: readonly AstNode[] }[] {
  // A bare call starts the action, and ends it when it is endable
  const callLists = (call: OperationCall) => ({
    start: [call],
    end: isEndableActionDefinition(lookup(getOperationCallName(call), call)) ? [call] : [],
  });

  if (isSequenceBlock(event)) {
    return event.items.map(item => {
      const { start, end } = item.actionCall
        ? callLists(item.actionCall)
        : { start: item.startOps, end: item.endOps };
      return { start: [...event.prelude, ...start], end: [...end, ...event.postlude] };
    });
  }
  if (isStaggerBlock(event)) {
    return [
      event.actionCall ? callLists(event.actionCall) : { start: event.startOps, end: event.endOps },
    ];
  }
  const action = event.action;
  // Partial AST (recovered after a syntax error)
  if (action === undefined) return [];
  if (isInlineEndableAction(action)) {
    return [{ start: action.startOperations, end: action.endOperations }];
  }
  if (isOperationCall(action)) return [callLists(action)];
  const isEndable = (call: OperationCall) =>
    isEndableActionDefinition(lookup(getOperationCallName(call), call));
  return [{ start: [action], end: eventLoopEnds(action, isEndable).ended }];
}

/** The list of `action` that a call runs: an end list ends an endable action, anything else starts it. */
function actionList(action: ActionDefinition, fromEnd: boolean): OperationList {
  if (!isEndableActionDefinition(action)) return { statements: action.operations, isEnd: false };
  return fromEnd
    ? { statements: action.endOperations, isEnd: true }
    : { statements: action.startOperations, isEnd: false };
}

/**
 * The operation calls of a list in the order they compile to, nested blocks
 * included. An interaction only adds a listener, so what it runs is left out.
 */
function operationCalls(statements: readonly AstNode[]): OperationCall[] {
  const calls: OperationCall[] = [];
  for (const statement of statements) {
    const nodes = AstUtils.streamAst(statement).iterator();
    for (let next = nodes.next(); !next.done; next = nodes.next()) {
      if (isInteractionStatement(next.value)) nodes.prune();
      else if (isOperationCall(next.value)) calls.push(next.value);
    }
  }
  return calls;
}

/** What runs a requested action: the first `startAction` / `endAction`, unless another request comes before it. */
function runOperation(
  calls: readonly OperationCall[],
  from: number,
  lookup: ActionLookup
): 'startAction' | 'endAction' | undefined {
  for (const call of calls.slice(from)) {
    const name = getOperationCallName(call);
    // An action call compiles to a request of its own
    if (name === 'requestAction' || lookup(name, call)) return undefined;
    if (name === 'startAction' || name === 'endAction') return name;
  }
  return undefined;
}

/** The argument given for `parameter` of a built-in operation call. */
function argumentOf(call: OperationCall, parameter: string): Expression | undefined {
  const parameters = getOperationSignature(getOperationCallName(call), call)?.parameters ?? [];
  return call.args[parameters.findIndex(({ name }) => name === parameter)];
}
