/**
 * When the steps of a program run (spec 072): the events of its timelines in the order of their
 * times, followed into the actions that they call. What a click, an event, `on enter` or `init`
 * runs has no moment: it can come before everything.
 */
import { AstUtils } from 'langium';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import {
  type ActionDefinition,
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
  isStringLiteral,
  isTimeline,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type Program,
  type Timeline,
  type TimelineEvent,
} from '../generated/ast.js';
import { calledAction } from './parameter-uses.js';

export interface Moment {
  readonly timeline: Timeline;
  readonly seconds: number;
  /** The start or the end of one event, or of one item of it, and which step in it */
  readonly block: number;
  readonly step: number;
}

export interface PlayedStep {
  readonly step: OperationStatement;
  readonly moment?: Moment;
  /** The call in the program itself that it runs by; undefined when it is written there */
  readonly call?: OperationCall;
  /** It stands in an `if` or `for`, or is one */
  readonly isConditional: boolean;
}

interface Block {
  readonly start: readonly OperationStatement[];
  readonly end: readonly OperationStatement[];
  readonly span?: { readonly start: number; readonly end?: number };
}

/** What the end of an event does with the call that is the event: it only ends an endable action */
const endedBy = (call: OperationStatement): readonly OperationStatement[] =>
  isOperationCall(call) && isEndableActionDefinition(calledAction(call)) ? [call] : [];

function blocksOf(
  event: TimelineEvent,
  { events, sequenceItems }: ReturnType<typeof resolveTimelineTimes>
): readonly Block[] {
  if (isSequenceBlock(event)) {
    return event.items.map(item => {
      const call = item.actionCall ? [item.actionCall] : undefined;
      return {
        start: [...event.prelude, ...(call ?? item.startOps)],
        end: [...(call ? endedBy(call[0]) : item.endOps), ...event.postlude],
        span: sequenceItems.get(item),
      };
    });
  }
  const spans = events.get(event) ?? [];
  const call = isStaggerBlock(event)
    ? event.actionCall
    : isInlineEndableAction(event.action)
      ? undefined
      : event.action;
  const block = call
    ? { start: [call], end: endedBy(call) }
    : isStaggerBlock(event)
      ? { start: event.startOps, end: event.endOps }
      : isInlineEndableAction(event.action)
        ? { start: event.action.startOperations, end: event.action.endOperations }
        : { start: [], end: [] };
  return spans.length > 0 ? spans.map(span => ({ ...block, span })) : [block];
}

/** Every step that `program` runs, once for each way that it comes to it */
export function playedSteps(program: Program): readonly PlayedStep[] {
  const played: PlayedStep[] = [];
  let blocks = 0;

  const play = (
    steps: readonly OperationStatement[],
    isEnd: boolean,
    at?: { readonly timeline: Timeline; readonly seconds: number }
  ): void => {
    const block = blocks++;
    let count = 0;
    const followAction = (
      action: ActionDefinition,
      ends: boolean,
      actions: readonly ActionDefinition[],
      isConditional: boolean,
      call?: OperationCall
    ): void => {
      if (actions.includes(action)) return;
      const inside = !isEndableActionDefinition(action)
        ? action.operations
        : ends
          ? action.endOperations
          : action.startOperations;
      follow(inside, [...actions, action], isConditional, call);
    };
    const follow = (
      list: readonly OperationStatement[],
      actions: readonly ActionDefinition[],
      isConditional: boolean,
      call?: OperationCall
    ): void => {
      for (const step of list) {
        const isBranch = isIfStatement(step) || isForStatement(step);
        const moment = at && { ...at, block, step: count++ };
        played.push({
          step,
          ...(moment && { moment }),
          ...(call && { call }),
          isConditional: isConditional || isBranch,
        });
        const inner = (body: readonly OperationStatement[]) =>
          follow(body, actions, isConditional || isBranch, call);
        if (isIfStatement(step)) {
          inner(step.thenOps);
          inner(step.elseOps);
        } else if (isForStatement(step) || isWithStatement(step)) {
          inner(step.body);
        } else if (isInteractionStatement(step)) {
          const action = step.call && calledAction(step.call);
          // What it runs comes later, or never
          if (action) started.add(action);
        } else if (isOperationCall(step)) {
          const action = calledAction(step);
          const isInProgram = AstUtils.findRootNode(step) === program;
          if (action) {
            const ends = isEnd && isEndableActionDefinition(action);
            followAction(action, ends, actions, isConditional, isInProgram ? step : call);
          }
        }
      }
    };
    follow(steps, [], false);
  };

  /** What something else starts: a click, or a name in a text */
  const started = new Set<ActionDefinition>();

  for (const statement of program.statements) {
    if (isEventActionDefinition(statement)) play(statement.operations, false);
    if (isInitBlock(statement)) {
      play(statement.startOperations, false);
      play(statement.endOperations, true);
    }
    if (!isTimeline(statement)) continue;
    for (const { kind, operations } of statement.lifecycle) play(operations, kind === 'leave');
    const times = resolveTimelineTimes(statement);
    for (const event of statement.events) {
      for (const { start, end, span } of blocksOf(event, times)) {
        const at = (seconds: number | undefined) =>
          seconds === undefined ? undefined : { timeline: statement, seconds };
        play(start, false, at(span?.start));
        play(end, true, at(span?.end));
      }
    }
  }

  // The actions that a controller or `requestAction` starts by their name
  const texts = new Set(
    AstUtils.streamAst(program)
      .filter(isStringLiteral)
      .map(({ value }) => value.replace(/^(?:start|end):/, ''))
  );
  const named = program.statements.filter(isActionDefinition).filter(({ name }) => texts.has(name));
  for (const action of [...started, ...named]) {
    if (isEndableActionDefinition(action)) {
      play(action.startOperations, false);
      play(action.endOperations, true);
    } else play(action.operations, false);
  }
  return played;
}

/** Whether `a` certainly runs before `b` */
export const isBefore = (a: Moment, b: Moment): boolean =>
  a.timeline === b.timeline && (a.block === b.block ? a.step < b.step : a.seconds < b.seconds);
