/**
 * Operation-statement and control-flow transformation.
 *
 * Extracted verbatim from `ast-transformer.ts` as part of the W2 decomposition
 * (CODE_ANALYSIS). This module groups the mutually-recursive operation cluster:
 * operation-call transformation, the operation-statement dispatcher, the control
 * flow constructs (if/for/break/continue), action-scoped variable declarations,
 * and operation-sequence dependency validation.
 */
import { Effect } from 'effect';
import { type AstNode, AstUtils } from 'langium';
import type { TransformError } from '../../errors/index.js';
import {
  type ActionDefinition,
  type BreakStatement,
  type ContinueStatement,
  type ForStatement,
  type IfStatement,
  type InteractionStatement,
  isSystemPropertyReference,
  type MessageCall,
  type OperationCall,
  type OperationStatement,
  type Program,
  type VariableDeclaration,
} from '../../generated/ast.js';
import { loopsAround } from '../../utils/loops.js';
import { messageSignature, resolveMessage } from '../../utils/message-scope.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { actionListOf, renameListedAction } from '../../utils/started-actions.js';
import { constantValueType, evaluateExpression } from '../expression-evaluator.js';
import { findActionByName } from '../name-resolver.js';
import { controllerMetadata, isKnownController } from '../operations/host-operations.js';
import { getOperationSignature } from '../operations/index.js';
import { mapParameters } from '../operations/mapper.js';
import { validateOperation } from '../operations/validator.js';
import type { JsonValue, OperationConfigIR } from '../types/eligius-ir.js';
import { buildActionCallOperations } from './action-call-operations.js';
import { transformCondition } from './condition-transformer.js';
import {
  endOf,
  isForwardedByCall,
  keepParameters,
  preserveErasedParameters,
  withoutForwardedParameters,
} from './erased-parameters.js';
import { transformExpression } from './expression-transformer.js';
import { resolveCompilerLibrary } from './library-imports.js';
import {
  buildInteractionOperations,
  type InteractionListener,
  interactionActionName,
  interactionListener,
  resolveInteractionPosition,
  routeActionName,
  sendActionData,
  sendActionName,
  sendMessageData,
} from './navigate-operations.js';
import {
  createRuntimeConcatCollector,
  lowerNodeOperations,
  withRuntimeValueLowering,
} from './runtime-values.js';
import { createEmptyScope, enterLoop, type ScopeContext } from './scope.js';
import { getProgram, getSourceLocation } from './source-location.js';

/**
 * Transform OperationCall → OperationConfigIR
 *
 * Handles function-style operation calls with positional parameters:
 *   selectElement("#title")
 *   animate({ opacity: 1 }, 500, "ease")
 *   setData({ "$operationdata.name": $scope.currentItem })
 *
 * Per DSL_DESIGN_DECISIONS.md Q3: Flattens wrapper objects automatically.
 * Constitution VII: Generates UUID for operation ID
 */
export const transformOperationCall = (
  opCall: OperationCall,
  scope: ScopeContext = createEmptyScope(),
  // A library action uses the host operations of the program it is compiled for
  declaring: AstNode = opCall
): Effect.Effect<OperationConfigIR, TransformError> =>
  Effect.gen(function* () {
    const operationName = getOperationCallName(opCall);
    const args = opCall.args || [];

    // Feature 035 T011: Transform addController into getControllerInstance + addControllerToElement
    // This is handled in transformOperationStatement which can return multiple operations
    // Here we just validate that addController is not called directly (it should be caught by validation)
    if (operationName === 'addController') {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message:
          'addController is syntactic sugar and should be transformed by transformOperationStatement',
        location: getSourceLocation(opCall),
      });
    }

    // T218: Validate operation before transforming
    const validationResult = validateOperation(operationName, args.length, declaring);
    if (!validationResult.success) {
      // Collect all validation errors and fail with first error
      const firstError = validationResult.errors[0];
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `${firstError.message}${firstError.hint ? `. ${firstError.hint}` : ''}`,
        location: getSourceLocation(opCall),
      });
    }

    // T223: Use parameter mapper to transform arguments to operationData
    const signature = getOperationSignature(operationName, declaring);
    if (!signature) {
      // This should never happen after validation, but handle defensively
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `Unknown operation: ${operationName}`,
        location: getSourceLocation(opCall),
      });
    }

    // BUG-001 FIX (T322): Transform Expression arguments to JsonValue before mapping
    // This ensures reference expressions (@@varName, @varName, paramName) are properly
    // transformed to their string representations ($scope.*, $operationdata.*)
    const transformedArgs: JsonValue[] = [];
    for (const arg of args) {
      const value = yield* transformExpression(arg, scope);
      transformedArgs.push(value);
    }

    // Map positional arguments to named parameters using operation signature
    const mappingResult = mapParameters(signature, transformedArgs);
    if (!mappingResult.success) {
      // Mapping failed - return first error
      const firstError = mappingResult.errors[0];
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `${firstError.message}${firstError.hint ? `. ${firstError.hint}` : ''}`,
        location: getSourceLocation(opCall),
      });
    }

    const operationData = withoutForwardedParameters(
      mappingResult.operationData as Record<string, JsonValue>,
      scope
    );

    return {
      // Constitution VII: UUID v4 for operation ID
      id: crypto.randomUUID(),
      systemName: operationName,
      operationData: Object.keys(operationData).length > 0 ? operationData : undefined,
      sourceLocation: getSourceLocation(opCall),
      origin: 'source',
    };
  });

/**
 * Transform OperationStatement → OperationConfigIR[]
 *
 * Handles all operation statement types:
 * - OperationCall: Direct operation invocation
 * - IfStatement: Syntactic sugar for when/otherwise/endWhen
 * - ForStatement: Syntactic sugar for forEach/endForEach
 *
 * Returns an array because control flow statements expand into multiple operations.
 *
 * Constitution VII: Generates UUIDs for all generated operations
 * T177, T180: Implements control flow transformations
 * T230: Accepts scope context for reference resolution
 */
export const transformOperationStatement = (
  stmt: OperationStatement,
  scope: ScopeContext = createEmptyScope(),
  isEndOperation: boolean = false,
  program?: Program,
  allActions?: ActionDefinition[]
): Effect.Effect<OperationConfigIR[], TransformError> => {
  if (scope.leaveOut?.has(stmt)) return Effect.succeed([]);
  // Operation calls, action calls and action-level consts may hold runtime
  // concatenations and forwarded runtime values; see runtime-values.ts.
  const operations =
    stmt.$type === 'OperationCall' ||
    stmt.$type === 'VariableDeclaration' ||
    stmt.$type === 'SendStatement'
      ? withRuntimeValueLowering(stmt, scope, statementScope =>
          transformStatement(stmt, statementScope, isEndOperation, program, allActions)
        )
      : transformStatement(stmt, scope, isEndOperation, program, allActions);
  // A parameter that these operations erase (`selectElement(selector)` removes
  // `selector`) is kept when the block still uses it; see erased-parameters.ts.
  // Blocks (if, for, with) do this for the statements inside them.
  return stmt.$type === 'OperationCall' ||
    stmt.$type === 'InteractionStatement' ||
    stmt.$type === 'SendStatement' ||
    stmt.$type === 'VariableDeclaration'
    ? Effect.map(operations, ops => preserveErasedParameters(stmt, ops, scope))
    : operations;
};

const transformStatement = (
  stmt: OperationStatement,
  scope: ScopeContext,
  isEndOperation: boolean,
  program: Program | undefined,
  allActions: ActionDefinition[] | undefined
): Effect.Effect<OperationConfigIR[], TransformError> =>
  Effect.gen(function* () {
    switch (stmt.$type) {
      case 'OperationCall': {
        // Feature 035 T011: Transform addController calls
        // addController('LabelController', "nav.home") →
        //   getControllerInstance({ systemName: 'LabelController' })
        //   addControllerToElement({ translationKey: "nav.home" })
        const operationName = getOperationCallName(stmt);

        if (operationName === 'addController') {
          const args = stmt.args || [];

          // First argument must be controller name (string literal)
          if (args.length === 0 || args[0].$type !== 'StringLiteral') {
            return yield* Effect.fail({
              _tag: 'TransformError' as const,
              kind: 'ValidationError' as const,
              message: 'addController requires controller name as first argument (string literal)',
              location: getSourceLocation(stmt),
            });
          }

          const controllerName = args[0].value;

          // Validate controller exists. A library action uses the host controllers of the
          // program it is compiled for.
          const declaring = program ?? stmt;
          if (!isKnownController(controllerName, declaring)) {
            return yield* Effect.fail({
              _tag: 'TransformError' as const,
              kind: 'ValidationError' as const,
              message: `Unknown controller: '${controllerName}'`,
              location: getSourceLocation(stmt),
            });
          }

          const controller = controllerMetadata(controllerName, declaring);
          if (!controller) {
            return yield* Effect.fail({
              _tag: 'TransformError' as const,
              kind: 'InvalidAction' as const,
              message: `Failed to get controller metadata for '${controllerName}'`,
              location: getSourceLocation(stmt),
            });
          }

          // Transform remaining arguments (args[1+]) to parameter object
          const paramArgs = args.slice(1);
          const missing = controller.parameters.slice(paramArgs.length).find(p => p.required);
          if (missing) {
            return yield* Effect.fail({
              _tag: 'TransformError' as const,
              kind: 'ValidationError' as const,
              message: `Missing required parameter '${missing.name}' for controller '${controllerName}'`,
              location: getSourceLocation(stmt),
            });
          }
          const parameterData: Record<string, JsonValue> = {};

          for (let i = 0; i < paramArgs.length; i++) {
            const param = controller.parameters[i];
            if (!param) {
              return yield* Effect.fail({
                _tag: 'TransformError' as const,
                kind: 'ValidationError' as const,
                message: `Too many parameters for controller '${controllerName}'`,
                location: getSourceLocation(stmt),
              });
            }

            const argValue = yield* transformExpression(paramArgs[i], scope);
            parameterData[param.name] = argValue;
          }

          // Generate two operations: getControllerInstance + addControllerToElement
          const operations: OperationConfigIR[] = [];

          // 1. getControllerInstance
          operations.push({
            id: crypto.randomUUID(),
            systemName: 'getControllerInstance',
            operationData: { systemName: controllerName },
            sourceLocation: getSourceLocation(stmt),
            origin: 'source',
          });

          // 2. addControllerToElement
          operations.push({
            id: crypto.randomUUID(),
            systemName: 'addControllerToElement',
            operationData: withEmittedActionNames(parameterData, stmt, scope),
            sourceLocation: getSourceLocation(stmt),
            origin: 'source',
          });

          return operations;
        }

        // T058: US3 - Check if this is an action call (for control flow in timelines)
        // If allActions is provided, search there (includes imported actions)
        // Otherwise, if program is passed, use it; otherwise walk up container chain
        const actionDef = allActions
          ? findActionByName(operationName, allActions)
          : findActionByName(operationName, program ?? (yield* getProgram(stmt)));

        if (actionDef) {
          // This is an action call - expand to requestAction + startAction/endAction
          // If isEndOperation is true and action is endable, use endAction instead of startAction

          // Transform arguments to actionOperationData
          let actionOperationData: Record<string, JsonValue> | undefined;
          if (stmt.args && stmt.args.length > 0) {
            const parameters = actionDef.parameters || [];

            // Check argument count matches parameter count
            if (stmt.args.length !== parameters.length) {
              return yield* Effect.fail({
                _tag: 'TransformError' as const,
                kind: 'ValidationError' as const,
                message: `Action '${operationName}' expects ${parameters.length} argument(s) but got ${stmt.args.length}. Expected: ${parameters.map(p => p.name).join(', ')}`,
                location: getSourceLocation(stmt),
              });
            }

            actionOperationData = {};
            for (let i = 0; i < parameters.length; i++) {
              const paramName = parameters[i].name;
              const argValue = yield* transformExpression(stmt.args[i], scope);
              if (isForwardedByCall(paramName, argValue, scope)) continue;
              actionOperationData[paramName] = argValue;
            }
          }

          // startAction or endAction (depending on context and action type)
          const isEndableAction = actionDef.$type === 'EndableActionDefinition';
          const actionOperation = isEndOperation && isEndableAction ? 'endAction' : 'startAction';

          // Library helpers are emitted under library-qualified names
          const systemName = scope.actionSystemNames?.get(operationName);
          return buildActionCallOperations(
            systemName ?? operationName,
            actionOperationData,
            getSourceLocation(stmt),
            actionOperation,
            systemName !== undefined && systemName !== operationName ? 'library-qualified' : 'call'
          );
        }

        // Not an action - treat as normal operation
        const op = yield* transformOperationCall(stmt, scope, program ?? stmt);
        return [op];
      }

      case 'IfStatement':
        // If/else → when/otherwise/endWhen sequence
        return yield* transformIfStatement(stmt, scope, program, allActions, isEndOperation);

      case 'ForStatement':
        // For loop → forEach/endForEach sequence
        return yield* transformForStatement(stmt, scope, program, allActions, isEndOperation);

      case 'VariableDeclaration':
        // Action-scoped variable → setVariable operation
        return yield* transformVariableDeclaration(stmt, scope);

      case 'BreakStatement':
        // break → breakForEach operation
        return yield* transformBreakStatement(stmt, scope);

      case 'ContinueStatement':
        // continue → continueForEach operation
        return yield* transformContinueStatement(stmt, scope);

      case 'WithStatement': {
        // Idea #17: with <selector> { ops } → selectElement(<selector>) + ops.
        // A runtime selector (`"#" + id`) is lowered like an operation argument.
        const concats = createRuntimeConcatCollector();
        const selector = yield* transformExpression(stmt.selector, {
          ...scope,
          runtimeConcats: concats,
        });
        const select = lowerNodeOperations(stmt, concats, [
          {
            id: crypto.randomUUID(),
            systemName: 'selectElement',
            operationData: withoutForwardedParameters({ selector }, scope),
            sourceLocation: getSourceLocation(stmt),
            origin: 'with',
          },
        ]);
        const bodyStart = endOf(stmt.selector);
        const kept = keepParameters(stmt, select, scope, bodyStart);
        const body: OperationConfigIR[] = [];
        for (const statement of stmt.body) {
          body.push(
            ...(yield* transformOperationStatement(
              statement,
              scope,
              isEndOperation,
              program,
              allActions
            ))
          );
        }
        return [...kept.operations, ...kept.restore(bodyStart), ...body];
      }

      case 'InteractionStatement': {
        // on <event> "#sel" <verb> →
        //   selectElement + getControllerInstance + addControllerToElement.
        // The synthetic action it references is emitted centrally in transformAST
        // (one per distinct verb, target and position, or per route name and form);
        // its name is derived purely so both sites agree. `run` names the called action.
        const interaction = stmt as InteractionStatement;
        const location = getSourceLocation(interaction);
        const listener = yield* listenerOf(interaction, program);
        if (interaction.verb === 'run') {
          return yield* transformRunInteraction(interaction, listener, scope, program, allActions);
        }
        if (interaction.routeName !== undefined) {
          return buildInteractionOperations(
            listener,
            routeActionName(interaction.routeName, interaction.play),
            location
          );
        }
        if (interaction.verb === 'send') {
          const { name, args } = yield* transformMessageCall(interaction.message, stmt, scope);
          return buildInteractionOperations(
            listener,
            sendActionName(name),
            location,
            sendActionData(args)
          );
        }
        const position = yield* resolveInteractionPosition(interaction);
        const actionName = interactionActionName(interaction.verb, interaction.target, position);
        return buildInteractionOperations(listener, actionName, location);
      }

      case 'SendStatement': {
        // Spec 067: send vote("a") → sendMessage({ messageName, messageArgs })
        const { name, args } = yield* transformMessageCall(stmt.call, stmt, scope);
        return [
          {
            id: crypto.randomUUID(),
            systemName: 'sendMessage',
            operationData: sendMessageData(name, args),
            sourceLocation: getSourceLocation(stmt),
            origin: 'source',
          },
        ];
      }

      default:
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidExpression' as const,
          message: `Unknown operation statement type: ${(stmt as any).$type}`,
          location: getSourceLocation(stmt),
        });
    }
  });

/** The parameters of a controller, its list of actions with the names that helpers are emitted under. */
function withEmittedActionNames(
  parameters: Record<string, JsonValue>,
  call: OperationCall,
  scope: ScopeContext
): Record<string, JsonValue> {
  const { actions } = parameters;
  if (!scope.actionSystemNames || !Array.isArray(actions) || !actionListOf(call)) return parameters;
  const emitted = (name: string) => scope.actionSystemNames?.get(name) ?? name;
  return {
    ...parameters,
    actions: actions.map(text =>
      typeof text === 'string' ? renameListedAction(text, emitted) : text
    ),
  };
}

/** The message of a `send`, by the name it has on the channel, and its arguments (spec 067). */
const transformMessageCall = (
  call: MessageCall | undefined,
  statement: AstNode,
  scope: ScopeContext
): Effect.Effect<{ readonly name: string; readonly args: JsonValue[] }, TransformError> =>
  Effect.gen(function* () {
    const invalid = (message: string) =>
      Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message,
        location: getSourceLocation(call ?? statement),
      });
    const message = call && resolveMessage(call, resolveCompilerLibrary);
    if (!call || !message) {
      return yield* invalid(`No message is named '${call?.message?.$refText ?? '?'}'`);
    }
    if (call.args.length !== message.parameters.length) {
      return yield* invalid(
        `Message ${messageSignature(message)} expects ${message.parameters.length} argument(s) but got ${call.args.length}`
      );
    }
    const args: JsonValue[] = [];
    for (const arg of call.args) args.push(yield* transformExpression(arg, scope));
    return { name: message.name, args };
  });

/**
 * `on <event> "#sel" run action(args)` (idea #19): the DOM listener starts the
 * action itself, with the arguments (compile-time values, validated) as its
 * `actionOperationData`.
 */
const transformRunInteraction = (
  interaction: InteractionStatement,
  listener: InteractionListener,
  scope: ScopeContext,
  program: Program | undefined,
  allActions: ActionDefinition[] | undefined
): Effect.Effect<OperationConfigIR[], TransformError> =>
  Effect.gen(function* () {
    const location = getSourceLocation(interaction);
    const call = interaction.call;
    const name = call ? getOperationCallName(call) : undefined;
    const actionDef =
      name === undefined
        ? undefined
        : allActions
          ? findActionByName(name, allActions)
          : findActionByName(name, program ?? (yield* getProgram(interaction)));
    if (!call || name === undefined || !actionDef) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `'run' starts an action, and '${name ?? '?'}' is not one`,
        location,
      });
    }
    const parameters = actionDef.parameters || [];
    if (call.args.length !== parameters.length) {
      return yield* Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `Action '${name}' expects ${parameters.length} argument(s) but got ${call.args.length}. Expected: ${parameters.map(p => p.name).join(', ')}`,
        location: getSourceLocation(call),
      });
    }
    const actionOperationData: Record<string, JsonValue> = {};
    for (let i = 0; i < parameters.length; i++) {
      actionOperationData[parameters[i].name] = yield* transformExpression(call.args[i], scope);
    }
    return buildInteractionOperations(
      listener,
      // Library helpers are emitted under library-qualified names
      scope.actionSystemNames?.get(name) ?? name,
      location,
      actionOperationData
    );
  });

/** The listener of an interaction; `on key` needs an element to attach to. */
const listenerOf = (
  interaction: InteractionStatement,
  program: Program | undefined
): Effect.Effect<InteractionListener, TransformError> => {
  const listener = interactionListener(interaction, program);
  return listener
    ? Effect.succeed(listener)
    : Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'ValidationError' as const,
        message: `'on key' outside a timeline needs an element: on key "${interaction.keys}" in "<selector>" …`,
        location: getSourceLocation(interaction),
      });
};

/**
 * Transform IfStatement → when/otherwise/endWhen operations (T177)
 *
 * Transforms:
 *   if (condition) {
 *     thenOps
 *   } else {
 *     elseOps
 *   }
 *
 * Into:
 *   when({ expression })
 *   [thenOps...]
 *   otherwise()
 *   [elseOps...]
 *   endWhen()
 *
 * The condition is serialized to the Eligius `when` expression string by
 * {@link transformCondition}. For if-without-else, otherwise() is omitted.
 *
 * `isEndOperation` is forwarded to both branches, so an endable action called
 * inside an `if` in an end block is ended (endAction) rather than restarted.
 */
export const transformIfStatement = (
  stmt: IfStatement,
  scope: ScopeContext = createEmptyScope(),
  program?: Program,
  allActions?: ActionDefinition[],
  isEndOperation: boolean = false
): Effect.Effect<OperationConfigIR[], TransformError> =>
  Effect.gen(function* () {
    const operations: OperationConfigIR[] = [];

    // Transform condition → Eligius when expression string
    const expression = yield* transformCondition(stmt.condition, scope);

    // 1. when({ expression }). It takes a parameter named `expression`; both
    // branches get it back, and so does the code after an `if` without `else`.
    const bodyStart = endOf(stmt.condition);
    const kept = keepParameters(
      stmt,
      [
        {
          id: crypto.randomUUID(),
          systemName: 'when',
          operationData: {
            expression,
          },
          sourceLocation: getSourceLocation(stmt),
          origin: 'source',
        },
      ],
      scope,
      bodyStart
    );
    operations.push(...kept.operations, ...kept.restore(bodyStart));

    // 2. Transform then operations (recursively handle nested control flow)
    // Create a new scope for the then block (constants don't leak to else)
    const thenScope: ScopeContext = {
      ...scope,
      scopedConstants: new Map(scope.scopedConstants), // Clone the map
    };
    for (const thenOp of stmt.thenOps) {
      const ops = yield* transformOperationStatement(
        thenOp,
        thenScope,
        isEndOperation,
        program,
        allActions
      );
      operations.push(...ops);
    }

    // 3. otherwise() and else operations (if present)
    if (stmt.elseOps.length > 0) {
      operations.push({
        id: crypto.randomUUID(),
        systemName: 'otherwise',
        operationData: {},
        sourceLocation: getSourceLocation(stmt),
        origin: 'source',
      });
      operations.push(...kept.restore(bodyStart));

      // Create a new scope for the else block (separate from then block)
      const elseScope: ScopeContext = {
        ...scope,
        scopedConstants: new Map(scope.scopedConstants), // Clone the map
      };
      for (const elseOp of stmt.elseOps) {
        const ops = yield* transformOperationStatement(
          elseOp,
          elseScope,
          isEndOperation,
          program,
          allActions
        );
        operations.push(...ops);
      }
    }

    // 4. endWhen()
    operations.push({
      id: crypto.randomUUID(),
      systemName: 'endWhen',
      operationData: {},
      sourceLocation: getSourceLocation(stmt),
      origin: 'source',
    });
    if (stmt.elseOps.length === 0) operations.push(...kept.restore(endOf(stmt)));

    return operations;
  });

/**
 * Transform ForStatement → forEach/endForEach operations (T180)
 *
 * Transforms:
 *   for (item in collection) {
 *     body
 *   }
 *
 * Into:
 *   forEach(collection, "item")
 *   [body operations...]
 *   endForEach()
 *
 * The item variable name is passed to forEach so Eligius can set it in the operation data context.
 *
 * `isEndOperation` is forwarded to the loop body (see {@link transformIfStatement}).
 */
export const transformForStatement = (
  stmt: ForStatement,
  scope: ScopeContext = createEmptyScope(),
  program?: Program,
  allActions?: ActionDefinition[],
  isEndOperation: boolean = false
): Effect.Effect<OperationConfigIR[], TransformError> =>
  Effect.gen(function* () {
    const operations: OperationConfigIR[] = [];

    // Transform collection expression
    const collection = yield* transformExpression(stmt.collection, scope);

    // 1. forEach(collection, itemName). It takes parameters with these names; the
    // body gets them back, and so does the code after the loop (which may not run).
    const bodyStart = endOf(stmt.collection);
    const kept = keepParameters(
      stmt,
      lowerNodeOperations(stmt, createRuntimeConcatCollector(), [
        {
          id: crypto.randomUUID(),
          systemName: 'forEach',
          operationData: withoutForwardedParameters({ collection, itemName: stmt.itemName }, scope),
          sourceLocation: getSourceLocation(stmt),
          origin: 'source',
        },
      ]),
      scope,
      bodyStart
    );
    operations.push(...kept.operations, ...kept.restore(bodyStart));

    // 2. Transform loop body (recursively handle nested control flow)
    // T232: inside the loop, @@itemName resolves to @@currentItem
    const loopScope = enterLoop(scope, stmt.itemName);
    if (isReadByInnerLoop(stmt)) {
      const save = keepParameters(
        stmt,
        lowerNodeOperations(stmt, createRuntimeConcatCollector(), [
          {
            id: crypto.randomUUID(),
            systemName: 'setVariable',
            operationData: {
              name: loopScope.loops[loopScope.loops.length - 1].savedAs,
              value: '$scope.currentItem',
            },
            sourceLocation: getSourceLocation(stmt),
            origin: 'loop-control',
          },
        ]),
        scope,
        bodyStart
      );
      operations.push(...save.operations, ...save.restore(bodyStart));
    }

    for (const bodyOp of stmt.body) {
      const ops = yield* transformOperationStatement(
        bodyOp,
        loopScope,
        isEndOperation,
        program,
        allActions
      );
      operations.push(...ops);
    }

    // 3. endForEach()
    operations.push({
      id: crypto.randomUUID(),
      systemName: 'endForEach',
      operationData: {},
      sourceLocation: getSourceLocation(stmt),
      origin: 'source',
    });
    operations.push(...kept.restore(endOf(stmt)));

    return operations;
  });

/** Whether a loop inside `loop` reads the item of `loop` (`@@name`), which it cannot see itself. */
const isReadByInnerLoop = (loop: ForStatement): boolean =>
  loop.body
    .flatMap(statement => [...AstUtils.streamAst(statement)])
    .filter(isSystemPropertyReference)
    .some(reference => {
      if (reference.name !== loop.itemName) return false;
      const around = loopsAround(reference);
      return around[0] !== loop && around.find(l => l.itemName === reference.name) === loop;
    });

/**
 * Transform BreakStatement → breakForEach operation
 *
 * Transforms:
 *   break
 *
 * Into:
 *   { systemName: 'breakForEach', operationData: {} }
 */
export const transformBreakStatement = (
  stmt: BreakStatement,
  _scope: ScopeContext = createEmptyScope()
): Effect.Effect<OperationConfigIR[], TransformError> =>
  Effect.succeed([
    {
      id: crypto.randomUUID(),
      systemName: 'breakForEach',
      operationData: {},
      sourceLocation: getSourceLocation(stmt),
      origin: 'loop-control',
    },
  ]);

/**
 * Transform ContinueStatement → continueForEach operation
 *
 * Transforms:
 *   continue
 *
 * Into:
 *   { systemName: 'continueForEach', operationData: {} }
 */
export const transformContinueStatement = (
  stmt: ContinueStatement,
  _scope: ScopeContext = createEmptyScope()
): Effect.Effect<OperationConfigIR[], TransformError> =>
  Effect.succeed([
    {
      id: crypto.randomUUID(),
      systemName: 'continueForEach',
      operationData: {},
      sourceLocation: getSourceLocation(stmt),
      origin: 'loop-control',
    },
  ]);

/**
 * Transform VariableDeclaration → setVariable operation (T184)
 *
 * Transforms:
 *   const duration = 500
 *
 * Into:
 *   setVariable("duration", 500)
 *
 * This creates an action-scoped variable that can be referenced with @varName.
 */
export const transformVariableDeclaration = (
  stmt: VariableDeclaration,
  scope: ScopeContext = createEmptyScope()
): Effect.Effect<OperationConfigIR[], TransformError> =>
  Effect.gen(function* () {
    // ACTION-SCOPED CONSTANT FOLDING: Try to evaluate at compile time
    // Build a combined constant map: global constants + action-scoped constants
    const combinedConstants = new Map([
      ...scope.programConstants.entries(),
      ...scope.scopedConstants.entries(),
    ]);

    const evalResult = evaluateExpression(stmt.value, combinedConstants);

    if (evalResult.canEvaluate) {
      // This is a constant that can be inlined!
      // Add it to the scope's constant map for later references
      scope.scopedConstants.set(stmt.name, {
        name: stmt.name,
        value: evalResult.value!,
        type: constantValueType(evalResult.value!),
        declaration: stmt,
        sourceLocation: {
          line: stmt.$cstNode?.range.start.line ?? 0,
          column: stmt.$cstNode?.range.start.character ?? 0,
          file: stmt.$document?.uri.fsPath ?? 'unknown',
        },
      });

      // Don't generate setVariable operation - constant will be inlined
      return [];
    }

    // Cannot evaluate - treat as regular variable
    // Transform the value expression normally
    const value = yield* transformExpression(stmt.value, scope);

    // Create setVariable operation
    const operation: OperationConfigIR = {
      id: crypto.randomUUID(),
      systemName: 'setVariable',
      operationData: {
        name: stmt.name,
        value,
      },
      sourceLocation: getSourceLocation(stmt),
      origin: 'source',
    };

    return [operation];
  });
