/**
 * Timeline-construct transformation (timed events, sequence/stagger blocks, and
 * the full timeline config).
 *
 * Extracted verbatim from `ast-transformer.ts` as part of the W2 decomposition
 * (CODE_ANALYSIS).
 */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type {
  ActionDefinition,
  LabeledEvent,
  OperationCall,
  OperationStatement,
  Program,
  SequenceBlock,
  SequenceItem,
  StaggerBlock,
  TimedEvent,
  Timeline,
} from '../../generated/ast.js';
import { containsRelativeTime } from '../../type-system-typir/utils/time-expression.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { eventsAndMarks, isOpenTimeRange } from '../../utils/time-constants.js';
import {
  DEFAULT_KEYBOARD_STEP,
  RELATIVE_DURATION_MESSAGE,
  RELATIVE_STEP_MESSAGE,
  SCROLL_DURATION_REQUIRED_MESSAGE,
} from '../../utils/time-units.js';
import { duplicateLifecycleMessage, lifecycleBlocks } from '../../utils/timeline-lifecycle.js';
import { findActionByName } from '../name-resolver.js';
import type { ConstantMap } from '../types/constant-folding.js';
import type {
  JsonValue,
  OperationConfigIR,
  TimelineActionIR,
  TimelineConfigIR,
} from '../types/eligius-ir.js';
import { buildActionCallOperations } from './action-call-operations.js';
import {
  captionsSettings,
  keyboardPositionSource,
  mapProviderToTimelineType,
  mediaPositionSource,
} from './config-builder.js';
import { transformExpression } from './expression-transformer.js';
import { timelineUri } from './navigate-operations.js';
import {
  transformForStatement,
  transformIfStatement,
  transformOperationStatement,
} from './operation-transformer.js';
import { resolveRouteTime } from './route-times.js';
import { createRuntimeConcatCollector, lowerNodeOperations } from './runtime-values.js';
import { createEmptyScope, type ScopeContext } from './scope.js';
import { getSourceLocation } from './source-location.js';
import { resolveTimelineTimes } from './time-resolver.js';
import {
  type EventSpan,
  inferredDuration,
  isOpenSpan,
  openEventSpan,
  openStaggerSpans,
  roundTime,
  sequenceSpans,
  staggerSpans,
  timedEventSpan,
  timedEventSpanFor,
} from './time-schedule.js';
import {
  type EventLabelTimes,
  evaluateTimeExpression,
  transformTimeExpression,
} from './time-transformer.js';

// Start/end arithmetic (rounding, sequences, staggers) lives in time-schedule.ts,
// shared with the IDE's time resolver so editor hints match the compiled times.

/**
 * Build TimelineConfigIR from timeline node
 *
 * This creates the full Eligius TimelineConfiguration structure.
 *
 * Constitution VII: Generates UUID for timeline ID to ensure global uniqueness
 * when configs are merged or multiple timelines exist.
 */
export const buildTimelineConfig = (
  timeline: Timeline,
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap
): Effect.Effect<TimelineConfigIR, TransformError> =>
  Effect.gen(function* () {
    // T189/T190: Transform timeline events to TimelineActionIR with relative time support
    // Track previous event end time for relative time expressions and sequence blocks
    const timelineActions: TimelineActionIR[] = [];
    let previousEventEndTime = 0;
    // Idea #10: times of labeled events (`at … as intro`), for `intro.start` / `intro.end`
    const labels = new Map<LabeledEvent, { start: number; end?: number }>();

    for (const event of eventsAndMarks(timeline)) {
      if (event.$type === 'MarkDeclaration') {
        // A name for a moment: emits nothing and is no "previous event"
        const time = yield* transformTimeExpression(event.time, previousEventEndTime, labels);
        labels.set(event, { start: roundTime(evaluateTimeExpression(time)) });
        continue;
      }
      // T190/T192: Check event type (sequence, stagger, or timed)
      if (event.$type === 'SequenceBlock') {
        // Transform sequence block into multiple timeline actions
        const sequenceActions = yield* transformSequenceBlock(
          event,
          previousEventEndTime,
          program,
          allActions,
          programConstants,
          labels
        );
        timelineActions.push(...sequenceActions);

        // Update previousEventEndTime to the end of the last sequence item
        if (sequenceActions.length > 0) {
          const lastAction = sequenceActions[sequenceActions.length - 1];
          previousEventEndTime =
            typeof lastAction.duration.end === 'number'
              ? lastAction.duration.end
              : evaluateTimeExpression(lastAction.duration.end);
        }
      } else if (event.$type === 'StaggerBlock') {
        // T192: Transform stagger block into multiple timeline actions with incremental delays
        const staggerActions = yield* transformStaggerBlock(
          event,
          previousEventEndTime,
          program,
          allActions,
          programConstants,
          labels
        );
        timelineActions.push(...staggerActions);

        // Update previousEventEndTime to the end of the last stagger item; open
        // items (`stagger … at <anchor>.. [ … ]`) leave it alone
        if (staggerActions.length > 0 && !event.open) {
          const lastAction = staggerActions[staggerActions.length - 1];
          previousEventEndTime =
            typeof lastAction.duration.end === 'number'
              ? lastAction.duration.end
              : evaluateTimeExpression(lastAction.duration.end);
        }
      } else {
        // TimedEvent: regular "at start..end { ... }" event
        const timelineAction = yield* transformTimedEvent(
          event,
          previousEventEndTime,
          program,
          allActions,
          programConstants,
          labels
        );
        timelineActions.push(timelineAction);
        if (event.name) {
          labels.set(
            event,
            timelineAction.open
              ? { start: timelineAction.duration.start as number }
              : {
                  start: timelineAction.duration.start as number,
                  end: timelineAction.duration.end as number,
                }
          );
        }

        // Update previous event end time for next event; an open range
        // (`at 5s..`) leaves it alone
        if (!timelineAction.open) {
          previousEventEndTime =
            typeof timelineAction.duration.end === 'number'
              ? timelineAction.duration.end
              : evaluateTimeExpression(timelineAction.duration.end);
        }
      }
    }

    // T188: Calculate total duration from events (duration inference); open
    // ranges have no end and are not counted
    const maxDuration = inferredDuration(
      timelineActions.map(
        (action): EventSpan =>
          action.open
            ? { start: 0, open: true }
            : {
                start: typeof action.duration.start === 'number' ? action.duration.start : 0,
                end: typeof action.duration.end === 'number' ? action.duration.end : 0,
              }
      )
    );

    // Audit idea #6: `on enter` / `on leave`, after the inference above (not counted)
    const lifecycleAction = yield* transformLifecycle(
      timeline,
      program,
      allActions,
      programConstants
    );

    // Feature 049: an explicit `duration` header option overrides the inferred one
    let duration = maxDuration;
    if (timeline.duration) {
      if (containsRelativeTime(timeline.duration)) {
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidTimeline' as const,
          message: RELATIVE_DURATION_MESSAGE,
          location: getSourceLocation(timeline.duration),
        });
      }
      duration = roundTime(
        evaluateTimeExpression(yield* transformTimeExpression(timeline.duration, 0, labels))
      );
    }

    // T271: Map provider to Eligius timeline type
    // T272: Generate uri (timeline name for animation, source path for mediaplayer)
    const timelineType = mapProviderToTimelineType(timeline.provider);
    const uri = timelineUri(timeline);

    // Feature 049: scroll timelines drive an animation timeline from the scroll
    // position of an element, through a per-timeline ScrollPositionSource
    if (timeline.provider === 'scroll' && !timeline.duration) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidTimeline' as const,
        message: SCROLL_DURATION_REQUIRED_MESSAGE,
        location: getSourceLocation(timeline),
      });
    }
    let step = DEFAULT_KEYBOARD_STEP;
    if (timeline.provider === 'keyboard' && timeline.step) {
      if (containsRelativeTime(timeline.step)) {
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidTimeline' as const,
          message: RELATIVE_STEP_MESSAGE,
          location: getSourceLocation(timeline.step),
        });
      }
      step = roundTime(
        evaluateTimeExpression(yield* transformTimeExpression(timeline.step, 0, labels))
      );
    }
    const positionSource =
      timeline.provider === 'scroll'
        ? {
            systemName: 'ScrollPositionSource',
            selector: timeline.scrollSelector ?? timeline.containerSelector,
            duration,
          }
        : timeline.provider === 'keyboard'
          ? keyboardPositionSource({
              duration,
              step,
              loop: timeline.loop,
              routes: routePositions(timeline),
            })
          : mediaPositionSource(
              timeline.provider,
              timeline.source,
              timeline.containerSelector,
              captionsSettings(timeline)
            );

    return {
      // Constitution VII: UUID v4 for globally unique timeline ID
      id: crypto.randomUUID(),
      uri,
      type: timelineType,
      duration,
      loop: timeline.loop,
      selector: timeline.containerSelector,
      ...(positionSource ? { positionSource } : {}),
      timelineActions: lifecycleAction ? [lifecycleAction, ...timelineActions] : timelineActions,
      sourceLocation: getSourceLocation(timeline),
    };
  });

/** The positions of the timeline's routes; one that is not known is reported by the route transformer. */
function routePositions(timeline: Timeline): number[] {
  if (timeline.routes.length === 0) return [];
  const resolved = resolveTimelineTimes(timeline);
  return timeline.routes
    .map(route => resolveRouteTime(route, resolved))
    .filter(position => position !== undefined);
}

/**
 * Timeline lifecycle blocks (audit idea #6):
 *
 *   on enter [ showView("#ch3") ]
 *   on leave [ hideView("#ch3") ]
 *
 * become one open-ended timeline action ({ start: 0 }, no end): Eligius starts
 * it whenever the timeline becomes active (it covers every position) and ends
 * it when the timeline is left (switch, stop, destroy), not when the content
 * ends. Undefined when the timeline has neither block.
 */
const transformLifecycle = (
  timeline: Timeline,
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap
): Effect.Effect<TimelineActionIR | undefined, TransformError> =>
  Effect.gen(function* () {
    const { enter, leave, duplicates } = lifecycleBlocks(timeline);
    if (duplicates.length > 0) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidTimeline' as const,
        message: duplicateLifecycleMessage(duplicates[0].kind),
        location: getSourceLocation(duplicates[0]),
      });
    }
    const first = enter ?? leave;
    if (!first) return undefined;

    // One scope for both blocks, like inline endable actions
    const scope = createEmptyScope(programConstants);
    const startOperations: OperationConfigIR[] = [];
    for (const statement of enter?.operations ?? []) {
      startOperations.push(
        ...(yield* transformOperationStatement(statement, scope, false, program, allActions))
      );
    }
    const endOperations: OperationConfigIR[] = [];
    for (const statement of leave?.operations ?? []) {
      endOperations.push(
        ...(yield* transformOperationStatement(statement, scope, true, program, allActions))
      );
    }

    // Spec 058 Phase 3 (P3): the blocks' own operations are `lifecycle`; operations with a
    // more specific origin (an interaction, a call, a `with`, ...) keep theirs
    const retag = (op: OperationConfigIR): OperationConfigIR =>
      op.origin === 'source' ? { ...op, origin: 'lifecycle' } : op;
    return {
      id: crypto.randomUUID(),
      name: 'timeline-lifecycle',
      duration: { start: 0, end: -1 },
      lifecycle: true as const,
      open: true as const,
      startOperations: startOperations.map(retag),
      endOperations: endOperations.map(retag),
      sourceLocation: getSourceLocation(first),
    };
  });

/**
 * Transform SequenceBlock → TimelineActionIR[] (T190)
 *
 * Transforms:
 *   sequence {
 *     intro() for 5s
 *     main() for 10s
 *     outro() for 3s
 *   }
 *
 * Into timeline actions with calculated times:
 *   at 0s..5s { intro() }
 *   at 5s..15s { main() }
 *   at 15s..18s { outro() }
 *
 * Idea #11: items may be inline blocks (`for 7s [ start ] [ end ]`), the block
 * may have an `each [ prelude ]` (before every item's start operations) and a
 * `then [ postlude ]` (after every item's end operations), and items may be
 * labeled (`as intro`) for `intro.start` / `intro.end` in later times.
 *
 * previousEventEndTime is the starting point for the first sequence item.
 */
const transformSequenceBlock = (
  sequence: SequenceBlock,
  previousEventEndTime: number,
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap,
  labels: Map<LabeledEvent, { start: number; end?: number }>
): Effect.Effect<TimelineActionIR[], TransformError> =>
  Effect.gen(function* () {
    const actions: TimelineActionIR[] = [];
    let currentTime = previousEventEndTime;

    for (const item of sequence.items) {
      // Transform duration expression to number
      const durationExpr = yield* transformTimeExpression(item.duration, currentTime, labels);
      const duration = evaluateTimeExpression(durationExpr);

      // Calculate time range: start at currentTime, end at currentTime + duration
      const [{ start, end }] = sequenceSpans(currentTime, [duration]);

      // One scope per item for its prelude, blocks and postlude (consts declared
      // in the prelude are visible in the item), like an inline endable action
      const scope = createEmptyScope(programConstants);
      const operations = (statements: readonly OperationStatement[], isEnd: boolean) =>
        Effect.gen(function* () {
          const result: OperationConfigIR[] = [];
          for (const statement of statements) {
            result.push(
              ...(yield* transformOperationStatement(statement, scope, isEnd, program, allActions))
            );
          }
          return result;
        });

      const prelude = yield* operations(sequence.prelude, false);
      let body: { start: OperationConfigIR[]; end: OperationConfigIR[]; name: string };
      if (item.actionCall) {
        body = yield* sequenceCallOperations(item, item.actionCall, allActions, programConstants);
      } else {
        body = {
          start: yield* operations(item.startOps, false),
          end: yield* operations(item.endOps, true),
          name: 'item',
        };
      }
      const postlude = yield* operations(sequence.postlude, true);

      actions.push({
        id: crypto.randomUUID(),
        name: `sequence-${body.name}-${start}-${end}`,
        duration: { start, end },
        startOperations: [...prelude, ...body.start],
        endOperations: [...body.end, ...postlude],
        sourceLocation: getSourceLocation(item),
      });
      if (item.name) labels.set(item, { start, end });

      // Update currentTime for next item
      currentTime = end;
    }

    return actions;
  });

/**
 * The operations of an `action() for 5s` sequence item: requestAction +
 * startAction, and requestAction + endAction for an endable action.
 */
const sequenceCallOperations = (
  item: SequenceItem,
  actionCall: OperationCall,
  allActions: ActionDefinition[],
  programConstants: ConstantMap
): Effect.Effect<
  { start: OperationConfigIR[]; end: OperationConfigIR[]; name: string },
  TransformError
> =>
  Effect.gen(function* () {
    const actionName = getOperationCallName(actionCall);
    const actionRef = findActionByName(actionName, allActions);

    // Check if this is an endable action or regular action
    const isEndableAction = actionRef?.$type === 'EndableActionDefinition';

    // Transform action arguments to actionOperationData
    const concats = createRuntimeConcatCollector();
    const argScope = { ...createEmptyScope(programConstants), runtimeConcats: concats };
    let actionOperationData: Record<string, JsonValue> | undefined;
    if (actionCall.args && actionCall.args.length > 0 && actionRef) {
      const parameters = actionRef.parameters || [];
      const args = actionCall.args;

      if (args.length !== parameters.length) {
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'ValidationError' as const,
          message: `Action '${actionName}' expects ${parameters.length} arguments but got ${args.length}`,
          location: getSourceLocation(item),
        });
      }

      actionOperationData = {};
      for (let i = 0; i < parameters.length; i++) {
        const paramName = parameters[i].name;
        const argValue = yield* transformExpression(args[i], argScope);
        actionOperationData[paramName] = argValue;
      }
    }

    const itemLocation = getSourceLocation(item);
    return {
      start: lowerNodeOperations(
        actionCall,
        concats,
        buildActionCallOperations(
          actionName,
          actionOperationData,
          itemLocation,
          'startAction',
          'sequence'
        )
      ),
      // End operations: only for endable actions
      end: isEndableAction
        ? lowerNodeOperations(
            actionCall,
            concats,
            buildActionCallOperations(
              actionName,
              actionOperationData,
              itemLocation,
              'endAction',
              'sequence'
            )
          )
        : [],
      name: actionName,
    };
  });

/**
 * Transform StaggerBlock → TimelineActionIR[] (T192)
 *
 * Transforms:
 *   stagger 200ms [".item-1", ".item-2", ".item-3"] with fadeIn() for 2s
 *
 * Into timeline actions with staggered start times:
 *   at 0s..2s { fadeIn(".item-1") }        // starts at 0s
 *   at 0.2s..2.2s { fadeIn(".item-2") }    // starts at 0.2s (0 + 200ms)
 *   at 0.4s..2.4s { fadeIn(".item-3") }    // starts at 0.4s (0 + 400ms)
 *
 * previousEventEndTime is the starting point (baseTime) for the first stagger item.
 */
const transformStaggerBlock = (
  stagger: StaggerBlock,
  previousEventEndTime: number,
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap,
  labels: EventLabelTimes
): Effect.Effect<TimelineActionIR[], TransformError> =>
  Effect.gen(function* () {
    const actions: TimelineActionIR[] = [];

    // Idea #10: `stagger … at <time>` anchors the first item explicitly
    // (relative times count from the previous event, as everywhere); without
    // it the first item starts where the previous event ends
    const base = stagger.anchor
      ? evaluateTimeExpression(
          yield* transformTimeExpression(stagger.anchor, previousEventEndTime, labels)
        )
      : previousEventEndTime;

    // Transform delay expression to milliseconds
    const delayExpr = yield* transformTimeExpression(stagger.delay, previousEventEndTime, labels);
    const delay = evaluateTimeExpression(delayExpr);

    // Transform duration expression to seconds; open items (`at <anchor>.. [ … ]`)
    // have none (the grammar gives every other stagger one)
    let duration: number | undefined;
    if (stagger.duration) {
      const durationExpr = yield* transformTimeExpression(
        stagger.duration,
        previousEventEndTime,
        labels
      );
      duration = evaluateTimeExpression(durationExpr);
    }
    const spansFor = (count: number): EventSpan[] =>
      duration === undefined
        ? openStaggerSpans(base, delay, count)
        : staggerSpans(base, delay, duration, count);

    // Transform items array
    const itemsValue = yield* transformExpression(
      stagger.items,
      createEmptyScope(programConstants)
    );

    // Items must be an array
    if (!Array.isArray(itemsValue)) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `Stagger items must be an array, got ${typeof itemsValue}`,
        location: getSourceLocation(stagger),
      });
    }

    // Check which form: action call or inline operations
    const hasActionCall = !!stagger.actionCall;

    if (hasActionCall) {
      // Form 1: stagger delay items with actionCall for duration
      const actionCall = stagger.actionCall!;
      const actionName = getOperationCallName(actionCall);
      const actionRef = findActionByName(actionName, allActions);

      // Check if this is an endable action or regular action
      const isEndableAction = actionRef?.$type === 'EndableActionDefinition';

      // Generate one timeline action per item
      const spans = spansFor(itemsValue.length);
      for (let i = 0; i < itemsValue.length; i++) {
        const item = itemsValue[i];
        const span = spans[i];

        // Build actionOperationData with the item as first argument
        const concats = createRuntimeConcatCollector();
        let actionOperationData: Record<string, JsonValue> | undefined;
        if (actionRef) {
          const parameters = actionRef.parameters || [];

          // First parameter gets the item value
          // Additional parameters come from actionCall args
          if (parameters.length > 0) {
            actionOperationData = {};
            actionOperationData[parameters[0].name] = item;

            // Map remaining parameters from actionCall args
            const args = actionCall.args || [];
            for (let j = 0; j < args.length && j + 1 < parameters.length; j++) {
              const paramName = parameters[j + 1].name;
              const argValue = yield* transformExpression(args[j], {
                ...createEmptyScope(programConstants),
                runtimeConcats: concats,
              });
              actionOperationData[paramName] = argValue;
            }
          }
        }

        // Build start and end operations
        const staggerLocation = getSourceLocation(stagger);
        const startOperations: OperationConfigIR[] = lowerNodeOperations(
          actionCall,
          concats,
          buildActionCallOperations(
            actionName,
            actionOperationData,
            staggerLocation,
            'startAction',
            'stagger'
          )
        );

        // End operations: Only generate for endable actions
        const endOperations: OperationConfigIR[] = isEndableAction
          ? lowerNodeOperations(
              actionCall,
              concats,
              buildActionCallOperations(
                actionName,
                actionOperationData,
                staggerLocation,
                'endAction',
                'stagger'
              )
            )
          : [];

        actions.push({
          id: crypto.randomUUID(),
          name: `stagger-${actionName}-${i}-${spanName(span)}`,
          ...spanDuration(span),
          startOperations,
          endOperations,
          sourceLocation: getSourceLocation(stagger),
        });
      }
    } else {
      // Form 2: stagger delay items for duration [ startOps ] [ endOps ]
      // Generate one timeline action per item with inline operations
      const spans = spansFor(itemsValue.length);
      for (let i = 0; i < itemsValue.length; i++) {
        const span = spans[i];

        // Transform inline operations with stagger scope
        // Inside stagger blocks, @item resolves to @@currentItem
        const staggerScope: ScopeContext = {
          inActionBody: false,
          actionParameters: [],
          loopVariableName: 'item', // Default variable name for stagger items
          scopedConstants: new Map(), // No scoped constants in stagger blocks
          programConstants,
        };

        const startOperations: OperationConfigIR[] = [];
        const endOperations: OperationConfigIR[] = [];

        for (const opStmt of stagger.startOps || []) {
          const ops = yield* transformOperationStatement(
            opStmt,
            staggerScope,
            false,
            program,
            allActions
          );
          startOperations.push(...ops);
        }

        for (const opStmt of stagger.endOps || []) {
          const ops = yield* transformOperationStatement(
            opStmt,
            staggerScope,
            true,
            program,
            allActions
          );
          endOperations.push(...ops);
        }

        // Bake the compile-time item / index / length into the inline ops.
        // Unlike a real `for`, a `stagger` emits independent timeline actions with
        // no runtime `forEach`, so `$scope.currentItem` (what `@@item` /
        // `@@currentItem` compile to) is never populated — references must be
        // resolved now. (Ops inside a nested forEach span are skipped: their
        // currentItem belongs to that inner loop, not the stagger item.)
        const item = itemsValue[i];
        bakeStaggerOps(startOperations, item, i, itemsValue.length);
        bakeStaggerOps(endOperations, item, i, itemsValue.length);

        actions.push({
          id: crypto.randomUUID(),
          name: `stagger-inline-${i}-${spanName(span)}`,
          ...spanDuration(span),
          startOperations,
          endOperations,
          sourceLocation: getSourceLocation(stagger),
        });
      }
    }

    return actions;
  });

/**
 * Substitute a stagger item's compile-time value for the `$scope.*` sentinels
 * that `@@currentItem` / `@@item` / `@@loopIndex` / `@@loopLength` compile to.
 *
 * Inline `stagger` blocks have no runtime `forEach`, so those scope properties
 * are never populated — but the item, index and length are known at compile time
 * (the items array must be a literal), so they're baked directly here, mirroring
 * how the action-call form bakes the item into `actionOperationData`.
 */
function bakeStaggerValue(
  value: JsonValue,
  item: JsonValue,
  index: number,
  length: number
): JsonValue {
  if (typeof value === 'string') {
    if (value === '$scope.currentItem') return item;
    if (value === '$scope.loopIndex') return index;
    if (value === '$scope.loopLength') return length;
    if (value.startsWith('$scope.currentItem.')) {
      // Property access on an object item, e.g. `@@currentItem.label`.
      const path = value.slice('$scope.currentItem.'.length).split('.');
      let cur: JsonValue = item;
      for (const key of path) {
        if (cur !== null && typeof cur === 'object' && !Array.isArray(cur) && key in cur) {
          cur = (cur as Record<string, JsonValue>)[key];
        } else {
          return value; // can't resolve at compile time — leave untouched
        }
      }
      return cur;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(v => bakeStaggerValue(v, item, index, length));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = bakeStaggerValue(v, item, index, length);
    }
    return out;
  }
  return value;
}

/**
 * Bake stagger item/index/length into a flat operation list, in place.
 *
 * Operations inside a nested `forEach … endForEach` span are skipped — their
 * `$scope.currentItem` belongs to that inner loop (which `forEach` populates at
 * runtime), not to the stagger item.
 */
function bakeStaggerOps(
  ops: OperationConfigIR[],
  item: JsonValue,
  index: number,
  length: number
): void {
  let forEachDepth = 0;
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k];
    if (op.systemName === 'endForEach') {
      forEachDepth = Math.max(0, forEachDepth - 1);
      continue;
    }
    if (forEachDepth === 0 && op.operationData) {
      ops[k] = {
        ...op,
        operationData: bakeStaggerValue(
          op.operationData as JsonValue,
          item,
          index,
          length
        ) as Record<string, JsonValue>,
      };
    }
    if (op.systemName === 'forEach') forEachDepth++;
  }
}

/**
 * Transform TimedEvent → TimelineActionIR
 *
 * Timed events are regular timeline events with explicit time ranges:
 * 1. Named action invocation: at 0s..5s { fadeIn() }
 * 2. Inline endable action: at 0s..5s [ ... ] [ ... ]
 *
 * T189: Supports relative time expressions (+2s means offset from previousEventEndTime)
 *
 * Constitution VII: Generates UUID for action ID to prevent conflicts when multiple
 * actions exist or configs are merged.
 */
const transformTimedEvent = (
  event: TimedEvent,
  previousEventEndTime: number,
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap,
  labels: EventLabelTimes
): Effect.Effect<TimelineActionIR, TransformError> =>
  Effect.gen(function* () {
    const timeRange = event.timeRange;
    if (!timeRange) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidEvent' as const,
        message: 'Timeline event missing time range',
        location: getSourceLocation(event),
      });
    }

    // Transform start and end times to numbers
    // T189: Pass previousEventEndTime for relative time resolution
    const startExpr = yield* transformTimeExpression(timeRange.start, previousEventEndTime, labels);
    const startTime = evaluateTimeExpression(startExpr);
    let span: EventSpan;
    if (timeRange.duration) {
      // `at <start> for <duration>` (Feature 048): end = start + duration
      if (containsRelativeTime(timeRange.duration)) {
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidEvent' as const,
          message: RELATIVE_DURATION_MESSAGE,
          location: getSourceLocation(timeRange.duration),
        });
      }
      const durationExpr = yield* transformTimeExpression(timeRange.duration, 0, labels);
      span = timedEventSpanFor(startTime, evaluateTimeExpression(durationExpr));
    } else if (timeRange.end) {
      const endExpr = yield* transformTimeExpression(timeRange.end, previousEventEndTime, labels);
      span = timedEventSpan(startTime, evaluateTimeExpression(endExpr));
    } else if (isOpenTimeRange(timeRange)) {
      // `at <start>..`: an open range, no end
      span = openEventSpan(startTime);
    } else {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidEvent' as const,
        message: 'Timeline event time range has no end or duration',
        location: getSourceLocation(timeRange),
      });
    }
    // Transform the action (either named invocation or inline)
    const action = event.action;
    const startOperations: OperationConfigIR[] = [];
    const endOperations: OperationConfigIR[] = [];

    if (action.$type === 'InlineEndableAction') {
      // Inline endable action: [ ... ] [ ... ]
      // One scope for both blocks, like named endable actions: foldable consts
      // declared earlier (in the start block too, for the end block) are inlined.
      const inlineScope = createEmptyScope(programConstants);
      for (const opStmt of action.startOperations) {
        const ops = yield* transformOperationStatement(
          opStmt,
          inlineScope,
          false,
          program,
          allActions
        );
        startOperations.push(...ops);
      }
      for (const opStmt of action.endOperations) {
        const ops = yield* transformOperationStatement(
          opStmt,
          inlineScope,
          true,
          program,
          allActions
        );
        endOperations.push(...ops);
      }
    } else if (action.$type === 'OperationCall') {
      // T024-T027: Unified syntax - direct action call without braces
      // Example: at 0s..5s fadeIn(".box", 1000)
      // This OperationCall should resolve to an action (validated in validator)

      const callName = getOperationCallName(action);

      // Find the action definition in all actions (includes imported ones)
      const actionDef = findActionByName(callName, allActions);

      if (!actionDef) {
        // Validation should have caught this, but handle defensively
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'ValidationError' as const,
          message: `Action '${callName}' not found. This should have been caught by validation.`,
          location: getSourceLocation(action),
        });
      }

      const isEndableAction = actionDef.$type === 'EndableActionDefinition';

      // Transform arguments to actionOperationData
      const concats = createRuntimeConcatCollector();
      let actionOperationData: Record<string, JsonValue> | undefined;
      if (action.args && action.args.length > 0) {
        const parameters = actionDef.parameters || [];

        if (action.args.length !== parameters.length) {
          return yield* Effect.fail({
            _tag: 'TransformError' as const,
            kind: 'ValidationError' as const,
            message: `Action '${callName}' expects ${parameters.length} arguments but got ${action.args.length}`,
            location: getSourceLocation(action),
          });
        }

        actionOperationData = {};
        for (let i = 0; i < parameters.length; i++) {
          const paramName = parameters[i].name;
          const argValue = yield* transformExpression(action.args[i], {
            ...createEmptyScope(programConstants),
            runtimeConcats: concats,
          });
          actionOperationData[paramName] = argValue;
        }
      }

      // Expand to requestAction + startAction (and requestAction + endAction for
      // endable actions)
      const actionLocation = getSourceLocation(action);
      startOperations.push(
        ...lowerNodeOperations(
          action,
          concats,
          buildActionCallOperations(callName, actionOperationData, actionLocation, 'startAction')
        )
      );

      // End operations: Only for endable actions
      if (isEndableAction) {
        endOperations.push(
          ...lowerNodeOperations(
            action,
            concats,
            buildActionCallOperations(callName, actionOperationData, actionLocation, 'endAction')
          )
        );
      }
    } else if (action.$type === 'ForStatement') {
      // T056: US3 - ForStatement in timeline context
      // Transform the for loop body and add to startOperations
      const forOps = yield* transformForStatement(
        action,
        createEmptyScope(programConstants),
        program,
        allActions
      );
      startOperations.push(...forOps);
    } else if (action.$type === 'IfStatement') {
      // T057: US3 - IfStatement in timeline context
      // Transform the if/else branches and add to startOperations
      const ifOps = yield* transformIfStatement(
        action,
        createEmptyScope(programConstants),
        program,
        allActions
      );
      startOperations.push(...ifOps);
    }

    // Idea #17: `target "<sel>"` selects the element at the head of the start
    // operations, and of the end operations when there are any
    if (event.target !== undefined) {
      const select = (): OperationConfigIR => ({
        id: crypto.randomUUID(),
        systemName: 'selectElement',
        operationData: { selector: event.target! },
        sourceLocation: getSourceLocation(event),
        origin: 'target',
      });
      startOperations.unshift(select());
      if (endOperations.length > 0) endOperations.unshift(select());
    }

    return {
      // Constitution VII: UUID v4 for globally unique action ID
      id: crypto.randomUUID(),
      name: `timeline-action-${spanName(span)}`, // Generate name from time range
      ...spanDuration(span),
      startOperations,
      endOperations,
      sourceLocation: getSourceLocation(event),
    };
  });

/** `<start>-<end>` of a span for an action name; `<start>-open` for an open range. */
const spanName = (span: EventSpan): string =>
  isOpenSpan(span) ? `${span.start}-open` : `${span.start}-${span.end}`;

/** The IR duration of a span: an open range has end -1 and the `open` flag (emitted without an end). */
const spanDuration = (
  span: EventSpan
): Pick<TimelineActionIR, 'duration'> & { readonly open?: true } =>
  isOpenSpan(span)
    ? { duration: { start: span.start, end: -1 }, open: true }
    : { duration: { start: span.start, end: span.end } };
