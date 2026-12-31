/**
 * Action and event-action definition transformation.
 *
 * Extracted verbatim from `ast-transformer.ts` as part of the W2 decomposition
 * (CODE_ANALYSIS).
 */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type {
  ActionDefinition,
  EndableActionDefinition,
  EventActionDefinition,
  Program,
  RegularActionDefinition,
} from '../../generated/ast.js';
import { getVisibleMessages } from '../../utils/message-scope.js';
import type { ConstantMap } from '../types/constant-folding.js';
import type { EndableActionIR, EventActionIR, OperationConfigIR } from '../types/eligius-ir.js';
import { resolveCompilerLibrary } from './library-imports.js';
import { transformOperationStatement } from './operation-transformer.js';
import { createParameterContext, type ScopeContext } from './scope.js';
import { getProgram, getSourceLocation } from './source-location.js';

/**
 * Transform Action Definition → EndableActionIR
 *
 * Handles both:
 * - Regular actions: action foo [ ... ]
 * - Endable actions: endable action foo [ ... ] [ ... ]
 *
 * Constitution VII: Generates UUID for action ID
 * T173: Validates operation dependencies
 */
export const transformActionDefinition = (
  actionDef: EndableActionDefinition | RegularActionDefinition,
  program: Program,
  allActions: ActionDefinition[],
  programConstants: ConstantMap,
  actionSystemNames?: ReadonlyMap<string, string>
): Effect.Effect<EndableActionIR, TransformError> =>
  Effect.gen(function* () {
    const startOperations: OperationConfigIR[] = [];
    const endOperations: OperationConfigIR[] = [];

    // T230: Create action scope with parameters
    const actionScope: ScopeContext = {
      inActionBody: true,
      actionParameters: (actionDef.parameters || []).map(p => p.name),
      loops: [],
      scopedConstants: new Map(), // Start with empty map for action-scoped constants
      programConstants,
      actionSystemNames,
    };

    if (actionDef.$type === 'EndableActionDefinition') {
      // Endable action: has start and end operations
      for (const opStmt of actionDef.startOperations) {
        const ops = yield* transformOperationStatement(
          opStmt,
          actionScope,
          false,
          program,
          allActions
        );
        startOperations.push(...ops);
      }
      for (const opStmt of actionDef.endOperations) {
        // End block: a nested endable action call is ended (endAction), not restarted
        const ops = yield* transformOperationStatement(
          opStmt,
          actionScope,
          true,
          program,
          allActions
        );
        endOperations.push(...ops);
      }
    } else {
      // Regular action: only has operations (treated as start operations)
      for (const opStmt of actionDef.operations) {
        const ops = yield* transformOperationStatement(
          opStmt,
          actionScope,
          false,
          program,
          allActions
        );
        startOperations.push(...ops);
      }
    }

    return {
      // Constitution VII: UUID v4 for globally unique action ID
      id: crypto.randomUUID(),
      name: actionDef.name,
      startOperations,
      endOperations,
      sourceLocation: getSourceLocation(actionDef),
    };
  });

/**
 * Transform Event Action Definition → IEventActionConfiguration (Feature 028 - T010, T021)
 *
 * Transforms an EventActionDefinition AST node into an Eligius IEventActionConfiguration.
 * This is a public API function used by tests and is synchronous (not wrapped in Effect).
 *
 * T021: Uses full transformation pipeline with event action parameter context.
 * Event action parameters are mapped to $operationData.eventArgs[n] by index.
 *
 * Event actions have:
 * - name: Action name
 * - id: UUID v4 (Constitution Principle VII)
 * - eventName: Event to listen for
 * - eventTopic: Optional topic namespace (undefined if not present)
 * - startOperations: Transformed operations array
 * - NO endOperations (event actions don't have end operations)
 *
 * @param eventAction - EventActionDefinition AST node
 * @param programConstants - Program-level constants to inline
 * @param program - The program the event action belongs to
 * @param allActions - The actions callable from the program (local AND imported,
 *   under their import alias). Without it only the program's local actions are
 *   found, so a call to an imported library action would be treated as an
 *   unknown operation.
 * @returns EventActionIR (an IEventActionConfiguration with the source locations of the event
 *   action and its operations, for the source map; `stripEventActionSourceLocation` removes them)
 */
export const transformEventAction = (
  eventAction: EventActionDefinition,
  programConstants: ConstantMap = new Map(),
  program?: Program,
  allActions?: ActionDefinition[]
): Effect.Effect<EventActionIR, TransformError> =>
  Effect.gen(function* () {
    // Guard: eventName is required for transformation (grammar allows optional for completion).
    // B2: surfaced through the typed error channel instead of a synchronous throw, so a
    // missing eventName produces a structured TransformError rather than crashing the compiler.
    // Spec 067: `on message vote` is the event `message` with the message as its topic
    const message = eventAction.message
      ? getVisibleMessages(
          program ?? (yield* getProgram(eventAction)),
          resolveCompilerLibrary
        ).find(visible => visible.name === eventAction.message?.$refText)?.message
      : undefined;
    const eventName = message ? 'message' : eventAction.eventName;
    if (!eventName) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidEvent' as const,
        message: `Event action "${eventAction.name}" is missing ${eventAction.message ? 'its message' : 'event name'}`,
        location: getSourceLocation(eventAction),
      });
    }

    // T021: Create parameter context for this event action
    const parameterNames = eventAction.parameters.map(p => p.name);
    const parameterContext = createParameterContext(parameterNames);

    // Create scope with event action parameter indices
    const eventActionScope: ScopeContext = {
      inActionBody: true,
      actionParameters: parameterNames,
      loops: [],
      scopedConstants: new Map(),
      programConstants,
      eventActionParameters: parameterContext.parameters, // T021: Pass parameter indices
    };

    // Transform each operation using the full pipeline.
    // B2: composed with `yield*` so inner failures propagate as TransformError through
    // the Effect channel instead of escaping `Effect.runSync` as an unhandled fiber crash.
    const operationIRs: OperationConfigIR[] = [];
    for (const opStmt of eventAction.operations) {
      const ops = yield* transformOperationStatement(
        opStmt,
        eventActionScope,
        false,
        program,
        allActions
      );
      operationIRs.push(...ops);
    }

    // Build EventActionIR (spec 058 Phase 2 FR-013: the locations feed the source map)
    return {
      id: crypto.randomUUID(), // UUID v4 per Constitution Principle VII
      name: eventAction.name,
      eventName,
      eventTopic: message?.name ?? eventAction.eventTopic, // undefined if not present
      startOperations: operationIRs,
      // Note: No endOperations property - event actions don't have end operations
      sourceLocation: getSourceLocation(eventAction),
    };
  });
