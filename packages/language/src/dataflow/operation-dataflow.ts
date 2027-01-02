/**
 * Operation-data dataflow with inferred action contracts (spec 047).
 *
 * Eligius passes one `operationData` object through an action's operations.
 * Operations declare dependencies (properties they read, e.g. addClass needs
 * `selectedElement`) and outputs (properties they add, e.g. selectElement adds
 * `selectedElement`); both come from the generated operation registry.
 *
 * Where an action body starts depends on how it is entered:
 * - timeline actions, sequence/stagger items: empty (plus the call's arguments)
 * - event actions: `{ eventArgs }`
 * - startAction/endAction from another action: the caller's whole operationData
 * - DOMEventListenerController, KeyboardController, `on <event> … run`:
 *   `actionOperationData` + `eventTarget` + `eventKey`, each
 *   listed action's result merging into the next
 *
 * So a regular action may rely on its caller: `action highlight() [ addClass("on") ]`
 * is fine when called after a selectElement. Each action therefore gets an
 * inferred contract: the properties it needs that it does not create itself.
 * Contracts propagate to call sites (transitively); only entry bodies, whose
 * starting state is known, report missing properties. A callee's outputs never
 * flow back to its caller (eligius start-action.ts restores the caller's data).
 *
 * This module is shared by the IDE validator (validators/dataflow-validator.ts)
 * and the compiler (ast-transformer.ts), so both accept the same programs.
 */
import { type AstNode, AstUtils } from 'langium';
import { findHostOperation, hostResult } from '../compiler/operations/host-operations.js';
import {
  findOperationsWithOutput,
  getOperationSignature,
  hasOperation,
} from '../compiler/operations/index.js';
import { literalItemCount } from '../compiler/transformers/time-resolver.js';
import {
  type ActionDefinition,
  type ArrayLiteral,
  type BinaryExpression,
  type EventActionDefinition,
  type Expression,
  isActionDefinition,
  isArrayLiteral,
  isBinaryExpression,
  isBooleanLiteral,
  isBreakStatement,
  isContinueStatement,
  isEndableActionDefinition,
  isEventActionDefinition,
  isForStatement,
  isIfStatement,
  isInitBlock,
  isInlineEndableAction,
  isInteractionStatement,
  isLibrary,
  isNullLiteral,
  isObjectLiteral,
  isOperationCall,
  isPropertyChainReference,
  isSendStatement,
  isSequenceBlock,
  isStaggerBlock,
  isStringLiteral,
  isTimedEvent,
  isTimeline,
  isVariableDeclaration,
  isWithStatement,
  type Library,
  type OperationCall,
  type OperationStatement,
  type Program,
} from '../generated/ast.js';
import { OperationDataTracker } from '../operation-data-tracker.js';
import { given } from '../typing/check-arguments.js';
import { DEPENDENCY_NAMES, DEPENDENCY_TYPES, engineFails } from '../typing/engine-failures.js';
import { declaredType, itemsOf, typeOf } from '../typing/expression-types.js';
import { loadedJsonType } from '../typing/json-type.js';
import { refusalOf } from '../typing/refusals.js';
import { recordGiven, sharedType } from '../typing/shared-data.js';
import { recordNames, stepTypeRecorder } from '../typing/step-types.js';
import {
  ANY,
  fieldOf,
  fits,
  itemType,
  jsonType,
  LIST,
  listOf,
  type Type,
} from '../typing/types.js';
import { eventLoopEnds } from '../utils/event-loop-ends.js';
import { isForbiddenProperty } from '../utils/forbidden-properties.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { misplaced, type OperationPlace } from '../utils/operation-places.js';
import { findSimilar } from '../utils/similar-names.js';
import {
  type ActionPhase,
  actionListOf,
  DOM_EVENT_CONTROLLER,
  KEYBOARD_CONTROLLER,
} from '../utils/started-actions.js';
import { writtenTexts } from '../utils/written-texts.js';
import { diagnosticCode } from '../validators/codes.js';

/** A property an action needs from whoever starts it. */
export interface Requirement {
  readonly property: string;
  /** The operation that reads the property. */
  readonly operation: string;
  /** The action whose body contains that operation (may be a transitively called one). */
  readonly action: string;
  /** It is only read, as `$operationdata.<property>`: without it the action still runs */
  readonly read?: boolean;
}

export type DataflowCode =
  | 'missing-dependency'
  | 'missing-action-dependency'
  | 'erased-property-access'
  | 'operation-data-not-set'
  | 'operation-data-type'
  | 'refused-value'
  | 'unknown-field'
  | 'operation-place';

export interface DataflowDiagnostic {
  readonly node: AstNode;
  /** The node property to highlight (`operationName` for calls). */
  readonly property?: string;
  readonly index?: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly code: DataflowCode;
  /** Names that are there, and that look like the one that is not */
  readonly suggestions?: readonly string[];
}

export interface DataflowEnvironment {
  /**
   * Resolve an action called by `name` from the scope of `context` (local and
   * imported actions, aliases included). Used for controller action lists and
   * for calls whose reference is not linked.
   */
  resolveAction(context: AstNode, name: string): ActionDefinition | undefined;
  /** What `getFormData` gives for the element that `selected` is; not needed to compile */
  formData?(selected: Type | undefined): Type;
}

/**
 * What these controllers give the actions they start, besides
 * actionOperationData: the event target and (Eligius 3.1) `eventKey`, the
 * KeyboardEvent.key (undefined for other DOM events).
 */
const DOM_EVENT_CONTROLLER_PROVIDES = ['eventTarget', 'eventKey'];

interface WalkContext {
  /** Entry body: its starting state is known, so unmet dependencies are errors. */
  readonly entry: boolean;
  /** Statements of an end block: endable callees are ended (endAction), not started. */
  readonly endBlock: boolean;
  /** The kind of list that the statements are in */
  readonly place: OperationPlace;
  /** Name of the action being analysed (for requirement messages). */
  readonly owner: string;
  /** Collects requirements when not an entry body. */
  readonly requires?: Map<string, Requirement>;
  /** Only to learn what the statements leave: nothing is written down. */
  readonly silent?: boolean;
  /** The `for` that the statements are in. */
  readonly loop?: LoopExits;
  /** Receives diagnostics; undefined while silently computing a contract. */
  readonly report?: (diagnostic: DataflowDiagnostic) => void;
}

/** The states at the `break` and `continue` statements of a `for` body. */
interface LoopExits {
  readonly breaks: OperationDataTracker[];
  readonly continues: OperationDataTracker[];
}

type ContractKey = { readonly action: ActionDefinition; readonly phase: ActionPhase };

/**
 * One analysis run. Contracts are memoized per instance; create a new instance
 * per validation or compilation, since the AST it reads may change between runs.
 */
export class OperationDataflow {
  private readonly contracts = new Map<
    ActionDefinition,
    Map<ActionPhase, Map<string, Requirement>>
  >();
  private readonly settled = new Set<string>();
  /** Contracts of the component being iterated: read, not recomputed, on recursion. */
  private readonly inProgress = new Set<string>();
  private readonly keyIds = new Map<ActionDefinition, number>();

  private readonly recordStep = stepTypeRecorder();

  constructor(private readonly env: DataflowEnvironment) {}

  /**
   * The properties `action` needs from whoever starts (`'start'`) or ends
   * (`'end'`) it, in the order first needed.
   */
  requirementsOf(action: ActionDefinition, phase: ActionPhase = 'start'): Requirement[] {
    return [...this.contractOf({ action, phase }).values()].filter(({ read }) => !read);
  }

  /** All dataflow diagnostics for the actions, event actions and timelines of `root`. */
  analyzeDocument(root: Program | Library): DataflowDiagnostic[] {
    const diagnostics: DataflowDiagnostic[] = [];
    // A sequence's `each` / `then` block is analyzed once per item: report each
    // finding on a node once
    const reported = new Map<AstNode, Set<string>>();
    const report = (diagnostic: DataflowDiagnostic) => {
      const messages = reported.get(diagnostic.node) ?? new Set<string>();
      if (messages.has(diagnostic.message)) return;
      messages.add(diagnostic.message);
      reported.set(diagnostic.node, messages);
      diagnostics.push(diagnostic);
    };

    const actions = isLibrary(root)
      ? root.actions
      : root.statements.filter((s): s is ActionDefinition => isActionDefinition(s));
    for (const action of actions) {
      for (const phase of phasesOf(action)) {
        // Non-entry: only erasures are reported; unmet dependencies are requirements
        this.walk(bodyOf(action, phase), this.initialState(action), {
          entry: false,
          endBlock: phase === 'end',
          place: 'action',
          owner: action.name,
          requires: new Map(),
          report,
        });
      }
    }
    if (isLibrary(root)) return diagnostics;

    for (const statement of root.statements) {
      if (isEventActionDefinition(statement)) {
        this.analyzeEventAction(statement, report);
      } else if (isInitBlock(statement)) {
        // spec 060 FR-011: the two lists of one init action, each from empty operation data
        this.walk(
          statement.startOperations,
          new OperationDataTracker(),
          entryContext('', false, report, 'action')
        );
        this.walk(
          statement.endOperations,
          new OperationDataTracker(),
          entryContext('', true, report, 'action')
        );
      } else if (isTimeline(statement)) {
        // `on enter` / `on leave` (audit idea #6): the start and end block of one
        // timeline action, each starting with empty operation data like inline blocks
        for (const block of statement.lifecycle) {
          this.walk(
            block.operations,
            new OperationDataTracker(),
            entryContext('', block.kind === 'leave', report)
          );
        }
        for (const event of statement.events) {
          this.analyzeTimelineEvent(event, report);
        }
      }
    }
    return diagnostics;
  }

  private analyzeEventAction(
    eventAction: EventActionDefinition,
    report: (d: DataflowDiagnostic) => void
  ): void {
    // Eligius starts event actions with { eventArgs } (actionregistry-eventbus-listener.ts)
    const state = new OperationDataTracker();
    state.assume('eventArgs', LIST);
    this.walk(
      eventAction.operations,
      state,
      entryContext(eventAction.name, false, report, 'action')
    );
  }

  private analyzeTimelineEvent(event: AstNode, report: (d: DataflowDiagnostic) => void): void {
    if (isTimedEvent(event)) {
      const action = event.action;
      // Idea #17: `target "<sel>"` selects the element before each block
      const fresh = () => {
        const state = new OperationDataTracker();
        if (event.target !== undefined) {
          this.applyOperation(
            'selectElement',
            event,
            state,
            entryContext('', false, () => {})
          );
          state.assume('selectedElement', elementOf(event.target));
        }
        return state;
      };
      if (isInlineEndableAction(action)) {
        this.walk(action.startOperations, fresh(), entryContext('', false, report));
        this.walk(action.endOperations, fresh(), entryContext('', true, report));
      } else if (isOperationCall(action)) {
        this.analyzeTimelineCall(action, report, fresh);
      } else if (action !== undefined) {
        // `for` or `if`; undefined in a half-typed event
        const seen = new Set<string>();
        const once = (d: DataflowDiagnostic) => {
          if (seen.has(d.message)) return;
          seen.add(d.message);
          report(d);
        };
        this.walk([action], fresh(), entryContext('', false, once));
        // The endable actions that a loop started end with the range
        const isEndable = (call: OperationCall) => isEndableActionDefinition(this.calleeOf(call));
        for (const call of eventLoopEnds(action, isEndable).ended) {
          const callee = this.calleeOf(call)!;
          this.checkCall(call, callee, 'end', fresh(), entryContext('', true, once));
        }
      }
    } else if (isSequenceBlock(event)) {
      // Idea #11: every item runs `each [..]` first and `then [..]` after its end;
      // inline items are start/end blocks like an inline `at` event
      for (const item of event.items) {
        if (item.actionCall) {
          if (event.prelude.length > 0) {
            this.walk(event.prelude, new OperationDataTracker(), entryContext('', false, report));
          }
          this.analyzeTimelineCall(item.actionCall, report);
          if (event.postlude.length > 0) {
            this.walk(event.postlude, new OperationDataTracker(), entryContext('', true, report));
          }
        } else {
          this.walk(
            [...event.prelude, ...item.startOps],
            new OperationDataTracker(),
            entryContext('', false, report)
          );
          this.walk(
            [...item.endOps, ...event.postlude],
            new OperationDataTracker(),
            entryContext('', true, report)
          );
        }
      }
    } else if (isStaggerBlock(event)) {
      if (event.actionCall) {
        this.analyzeTimelineCall(event.actionCall, report);
      } else {
        this.walk(event.startOps, new OperationDataTracker(), entryContext('', false, report));
        this.walk(event.endOps, new OperationDataTracker(), entryContext('', true, report));
      }
    }
  }

  /**
   * A timeline-level call: an action started (and, when endable, ended) by the
   * engine with only its arguments, or a plain operation.
   */
  private analyzeTimelineCall(
    call: OperationCall,
    report: (d: DataflowDiagnostic) => void,
    fresh: () => OperationDataTracker = () => new OperationDataTracker()
  ): void {
    const callee = this.calleeOf(call);
    if (!callee) {
      this.walk([call], fresh(), entryContext('', false, report));
      return;
    }
    const seen = new Set<string>();
    for (const phase of phasesOf(callee)) {
      this.checkCall(call, callee, phase, fresh(), {
        ...entryContext('', phase === 'end', report),
        // The same requirement of start and end blocks is reported once
        report: d => {
          if (!seen.has(d.message)) {
            seen.add(d.message);
            report(d);
          }
        },
      });
    }
  }

  private initialState(action: ActionDefinition): OperationDataTracker {
    // Action arguments arrive as operationData keys (startAction's actionOperationData)
    const state = new OperationDataTracker();
    for (const parameter of action.parameters) {
      state.assume(parameter.name, declaredType(parameter));
    }
    return state;
  }

  private walk(
    statements: readonly OperationStatement[],
    state: OperationDataTracker,
    ctx: WalkContext
  ): OperationDataTracker {
    let current = state;
    for (const statement of statements) {
      if (isOperationCall(statement)) {
        this.walkCall(statement, current, ctx);
      } else if (isSendStatement(statement)) {
        this.read(statement, current, ctx);
        this.applyOperation('sendMessage', statement, current, ctx);
      } else if (isIfStatement(statement)) {
        this.read(statement.condition, current, ctx);
        // Each branch starts from the pre-branch state; after the join only
        // properties available in both remain (a missing else is the pre-state).
        const thenState = this.walk(statement.thenOps, current.clone(), ctx);
        const elseState = this.walk(statement.elseOps, current.clone(), ctx);
        thenState.merge(elseState);
        current = thenState;
      } else if (isForStatement(statement)) {
        this.read(statement.collection, current, ctx);
        // One operationData goes through all iterations, so what the body erases is gone in the
        // next one and after the loop. It may run zero times, so what it adds may be missing.
        const count = literalItemCount(statement.collection);
        const again = count === undefined || count > 1;
        const loop: LoopExits = { breaks: [], continues: [] };
        const start = again ? this.startOfLoop(statement.body, current, ctx) : current.clone();
        const next = this.walk(statement.body, start, { ...ctx, loop });
        for (const state of loop.continues) next.merge(state);
        if (again) {
          this.walk(statement.body, next.clone(), {
            ...ctx,
            loop: { breaks: [], continues: [] },
          });
        }
        if (count !== 0) {
          // A list with items in it: the body runs, and what it sets is there after it
          const skipped = count === undefined ? [current] : [];
          for (const state of [...loop.breaks, ...skipped]) next.merge(state);
          current = next;
        }
      } else if (isBreakStatement(statement) || isContinueStatement(statement)) {
        const exits = isBreakStatement(statement) ? ctx.loop?.breaks : ctx.loop?.continues;
        exits?.push(current.clone());
        current.markUnreachable();
      } else if (isWithStatement(statement)) {
        this.read(statement.selector, current, ctx);
        // Idea #17: selectElement(<selector>), then the body; the selection stays
        this.applyOperation('selectElement', statement, current, ctx, [statement.selector]);
        current = this.walk(statement.body, current, ctx);
      } else if (isInteractionStatement(statement)) {
        // Compiles to selectElement + getControllerInstance + addControllerToElement
        for (const operation of [
          'selectElement',
          'getControllerInstance',
          'addControllerToElement',
        ]) {
          this.applyOperation(operation, statement, current, ctx);
        }
        // Idea #19: the listener starts a `run` action later, with fresh data
        if (statement.verb === 'run' && statement.call && ctx.report) {
          this.checkRunAction(
            statement.call,
            statement.keys === undefined ? DOM_EVENT_CONTROLLER : KEYBOARD_CONTROLLER,
            ctx.report
          );
        }
      } else if (isVariableDeclaration(statement)) this.read(statement.value, current, ctx);
    }
    return current;
  }

  private walkCall(call: OperationCall, state: OperationDataTracker, ctx: WalkContext): void {
    const callee = this.calleeOf(call);
    // The arguments of a controller are for what it starts later
    if (getOperationCallName(call) !== 'addController') this.read(call, state, ctx);
    if (callee) {
      const phase = ctx.endBlock && isEndableActionDefinition(callee) ? 'end' : 'start';
      this.checkCall(call, callee, phase, state, ctx);
      return;
    }

    const name = getOperationCallName(call);
    if (name === 'addController') {
      // Compiles to getControllerInstance + addControllerToElement
      this.applyOperation('getControllerInstance', call, state, ctx);
      this.applyOperation('addControllerToElement', call, state, ctx);
      if (ctx.report) this.checkControllerActions(call, ctx.report);
      return;
    }

    if (hasOperation(name, call)) {
      this.applyOperation(name, call, state, ctx, call.args);
      const host = findHostOperation(name, call);
      if (host ? !hostResult(host) : name === 'customFunction') state.markUncertain();
    }
    // Unknown names are reported by the operation-existence validator
  }

  /** An action call: requestAction, the callee's contract, then startAction/endAction. */
  private checkCall(
    call: OperationCall,
    callee: ActionDefinition,
    phase: ActionPhase,
    state: OperationDataTracker,
    ctx: WalkContext
  ): void {
    this.applyOperation('requestAction', call, state, ctx);
    for (const requirement of this.contractOf({ action: callee, phase }).values()) {
      if (requirement.read) {
        this.readBy(requirement, callee.name, call, state, ctx);
        continue;
      }
      if (state.hasProperty(requirement.property)) continue;
      this.unmet(requirement.property, call, state, ctx, {
        code: diagnosticCode('missing-action-dependency'),
        requirement,
        message: `Action '${callee.name}' requires '${requirement.property}' (${usedBy(requirement)}), which is not available here - ensure it is created before calling '${callee.name}'${providerHint(requirement.property)}`,
      });
    }
    // The callee's outputs do not flow back: the caller continues with its own data
    this.applyOperation(phase === 'end' ? 'endAction' : 'startAction', call, state, ctx);
  }

  /**
   * `addController("DOMEventListenerController", event, ["a", "end:b"], data?)`
   * (or `addController("KeyboardController", keys, [...], data?)`) starts the
   * listed actions with only `actionOperationData` + `eventTarget` + `eventKey`,
   * each one's result merging into the next. A non-literal list is an unknown
   * caller and is not checked.
   */
  private checkControllerActions(
    call: OperationCall,
    report: (d: DataflowDiagnostic) => void
  ): void {
    const list = actionListOf(call);
    if (!list) return;
    const { controller, actions, data } = list;

    const state = new OperationDataTracker();
    for (const property of DOM_EVENT_CONTROLLER_PROVIDES) state.assume(property);
    if (data !== undefined) {
      const keys = literalObjectKeys(data);
      if (keys) {
        for (const key of keys) state.assume(key);
      } else {
        state.markUnknown();
      }
    }

    for (const listed of actions) {
      if (!listed) return; // dynamic list from here on: unknown
      const { element, name } = listed;
      const action = this.env.resolveAction(call, name);
      if (!action) continue; // reported by the controller validators
      const phase: ActionPhase =
        listed.phase === 'end' && isEndableActionDefinition(action) ? 'end' : 'start';

      for (const requirement of this.contractOf({ action, phase }).values()) {
        if (state.hasProperty(requirement.property)) continue;
        if (requirement.read) {
          report(notSet(element, name, requirement.property));
          continue;
        }
        report({
          severity: 'error',
          node: element,
          code: diagnosticCode('missing-action-dependency'),
          message: `Action '${name}' requires '${requirement.property}' (${usedBy(requirement)}), which ${controller} does not provide: it starts its actions with only eventTarget, eventKey and actionOperationData${providerHint(requirement.property)}`,
        });
      }
      // This action's result is the next one's starting data
      const exit = this.exitState(action, phase);
      for (const property of exit.getAvailableProperties()) {
        state.assume(property);
      }
      if (exit.isUnknown()) state.markUnknown();
    }
  }

  /**
   * `on <event> "<sel>" run action(args)` (idea #19): DOMEventListenerController
   * starts the action with only eventTarget, eventKey and its arguments.
   */
  private checkRunAction(
    call: OperationCall,
    controller: string,
    report: (d: DataflowDiagnostic) => void
  ): void {
    const action = this.calleeOf(call);
    if (!action) return; // `run` of a non-action: reported by the interaction validator
    const state = new OperationDataTracker();
    for (const property of DOM_EVENT_CONTROLLER_PROVIDES) state.assume(property);
    for (const parameter of action.parameters ?? []) state.assume(parameter.name);
    for (const requirement of this.contractOf({ action, phase: 'start' }).values()) {
      if (state.hasProperty(requirement.property)) continue;
      if (requirement.read) {
        report(notSet(call, action.name, requirement.property));
        continue;
      }
      report({
        severity: 'error',
        node: call,
        code: diagnosticCode('missing-action-dependency'),
        message: `Action '${action.name}' requires '${requirement.property}' (${usedBy(requirement)}), which is not available when the event runs it: ${controller} starts it with only eventTarget, eventKey and its arguments${providerHint(requirement.property)}`,
      });
    }
  }

  /** The operationData an action leaves behind, assuming its contract is met. */
  private exitState(action: ActionDefinition, phase: ActionPhase): OperationDataTracker {
    const state = this.initialState(action);
    for (const requirement of this.contractOf({ action, phase }).values()) {
      state.assume(requirement.property);
    }
    return this.walk(bodyOf(action, phase), state, {
      entry: false,
      endBlock: phase === 'end',
      place: 'action',
      owner: action.name,
      requires: new Map(),
    });
  }

  /**
   * The state in which the body of a `for` starts: what is there before it, and the types of what
   * an earlier round can have left.
   */
  private startOfLoop(
    body: readonly OperationStatement[],
    before: OperationDataTracker,
    ctx: WalkContext
  ): OperationDataTracker {
    const start = before.clone();
    let known = start.joinTypes(start);
    for (let round = 0; round < 3; round++) {
      const loop: LoopExits = { breaks: [], continues: [] };
      const silent = { ...ctx, loop, silent: true, report: undefined, requires: undefined };
      const after = this.walk(body, start.clone(), silent);
      for (const state of loop.continues) after.merge(state);
      const now = start.joinTypes(after);
      if (now === known) return start;
      known = now;
    }
    start.forgetTypes();
    return start;
  }

  /** The `$operationdata.<name>` reads in `node`: what each one is here, and whether it is set. */
  private read(node: AstNode | undefined, state: OperationDataTracker, ctx: WalkContext): void {
    if (!node) return; // a half-typed statement
    for (const chain of AstUtils.streamAst(node)) {
      if (!isPropertyChainReference(chain) || chain.scope !== 'operationdata') continue;
      const [property] = chain.properties;
      if (!property) {
        const fields = state.names().map(name => [name, { type: state.typeOf(name) ?? ANY }]);
        recordNames(chain, Object.fromEntries(fields));
        continue;
      }
      // The compiler keeps the value of a parameter, and `readOf` has its type
      if (isParameterAt(chain, property)) continue;
      const type = state.typeOf(property);
      if (!ctx.silent) this.recordStep(chain, type ?? ANY);
      if (type === undefined) this.unset(property, chain, state, ctx);
      else if (state.isOnlySometimesSet(property) && !isGuarded(chain)) {
        ctx.report?.({
          severity: 'warning',
          node: chain,
          property: 'properties',
          index: 0,
          code: diagnosticCode('operation-data-not-set'),
          message: `'$operationdata.${property}' can have no value here: it is only set in an 'if' or 'for' before this`,
        });
      }
    }
    // `when("$operationdata.a == 1")`: the chains are in the text
    for (const { expression: text, chains } of isOperationCall(node) ? writtenTexts(node) : []) {
      for (const { chain } of chains) {
        const [scope, property] = chain.split(/[.[+]/);
        if (scope.toLowerCase() !== '$operationdata' || isParameterAt(text, property)) continue;
        if (state.typeOf(property) === undefined) this.unset(property, text, state, ctx);
      }
    }
    // `setData({ "$operationdata.card.title": … })` needs the card
    if (isOperationCall(node) && getOperationCallName(node) === 'setData') {
      const [data] = node.args;
      for (const field of isObjectLiteral(data) ? data.properties : []) {
        const [scope, property, ...rest] = String(field.key).split('.');
        if (scope.toLowerCase() !== '$operationdata' || rest.length === 0) continue;
        if (state.typeOf(property) === undefined) this.unset(property, field, state, ctx);
      }
    }
  }

  /** A read of a property that is not there on any path */
  private unset(
    property: string,
    node: AstNode,
    state: OperationDataTracker,
    ctx: WalkContext
  ): void {
    if (isForbiddenProperty(property)) return; // `forbidden-property` has it
    const erasure =
      state.findErasurePoint(property) ?? (ctx.entry ? undefined : state.findClearing(property));
    if (!ctx.entry && !erasure) {
      if (ctx.requires && !ctx.requires.has(property)) {
        const requirement = { property, operation: '', action: ctx.owner, read: true };
        ctx.requires.set(property, requirement);
      }
      return;
    }
    const suggestions = erasure ? [] : findSimilar(property, state.names());
    const why = erasure
      ? `it was erased by operation '${erasure.operation}'`
      : `no operation before it in this block sets it${suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : providerHint(property)}`;
    ctx.report?.({
      severity: 'warning',
      node,
      ...(isPropertyChainReference(node) && { property: 'properties', index: 0, suggestions }),
      code: diagnosticCode('operation-data-not-set'),
      message: `'$operationdata.${property}' has no value here: ${why}`,
    });
  }

  /** The action `name` reads a property of the one who calls it */
  private readBy(
    requirement: Requirement,
    name: string,
    call: OperationCall,
    state: OperationDataTracker,
    ctx: WalkContext
  ): void {
    const { property } = requirement;
    if (state.typeOf(property) !== undefined) return;
    if (ctx.entry) ctx.report?.(notSet(call, name, property));
    else if (ctx.requires && !ctx.requires.has(property)) ctx.requires.set(property, requirement);
  }

  /** What an earlier operation left, which this one reads, but cannot work with */
  private checkDependencyValues(
    operation: string,
    node: AstNode,
    state: OperationDataTracker,
    ctx: WalkContext
  ): void {
    if (!ctx.report) return;
    for (const { name } of getOperationSignature(operation, node)?.dependencies ?? []) {
      const value = state.typeOf(name);
      const needed = DEPENDENCY_TYPES[name];
      if (!value || !needed) continue;
      const at = { node, ...(isOperationCall(node) && { property: 'operationName' }) };
      if (!fits(value, needed)) {
        const json = jsonType(value);
        const fails = json !== undefined && engineFails(operation, name, json);
        ctx.report({
          ...at,
          severity: fails ? 'error' : 'warning',
          code: diagnosticCode('operation-data-type'),
          message: `'${operation}' needs ${DEPENDENCY_NAMES[name]} in '$operationdata.${name}', which is ${given(value, needed)} here`,
        });
        continue;
      }
      const refusal = refusalOf(operation, name, value, node);
      if (!refusal) continue;
      ctx.report({
        ...at,
        severity: refusal.severity,
        code: diagnosticCode('refused-value'),
        message: `'$operationdata.${name}' is refused by '${operation}': ${refusal.reason}`,
      });
    }
  }

  /** The names of operation data that a call copies, or clears; what it copies is recorded */
  private checkNames(
    operation: string,
    args: readonly Expression[],
    state: OperationDataTracker,
    ctx: WalkContext
  ): void {
    const isCopied = operation === 'setGlobalData';
    const isCleared =
      operation === 'clearOperationData' || operation === 'removePropertiesFromOperationData';
    const [list] = args;
    if (!list || !(isCopied || (isCleared && ctx.entry))) return;
    for (const { value, node } of itemsOf(list)) {
      if (!isStringLiteral(value)) continue;
      const type = state.typeOf(value.value);
      if (type === undefined) this.unset(value.value, node, state, ctx);
      const call = list.$container;
      if (isCopied && !ctx.silent && call) recordGiven(call, value.value, type ?? ANY);
    }
  }

  /** `filterArray()` without anything to look for */
  private checkSearch(
    operation: string,
    node: AstNode,
    state: OperationDataTracker,
    ctx: WalkContext,
    args: readonly Expression[] = []
  ): void {
    const word = { filterArray: 'filter', findInArray: 'find' }[operation];
    if (!word || !ctx.entry) return;
    const has = (name: string) =>
      isGiven(argumentFor(operation, name, args)) || state.typeOf(name) !== undefined;
    const [property, value, predicate] = ['Property', 'Value', 'Predicate'].map(
      name => `${word}${name}`
    );
    if (has(predicate) || (has(property) && has(value))) return;
    ctx.report?.({
      severity: 'error',
      node,
      property: isOperationCall(node) ? 'operationName' : undefined,
      code: diagnosticCode('missing-dependency'),
      message: `'${operation}' needs '${property}' and '${value}', or a '${predicate}'`,
    });
  }

  /** A search or a sort by a field that none of the items has */
  private checkItemField(
    operation: string,
    node: AstNode,
    state: OperationDataTracker,
    ctx: WalkContext,
    args: readonly Expression[]
  ): void {
    const parameter = ITEM_FIELDS[operation];
    const argument = parameter && argumentFor(operation, parameter, args);
    if (!argument || !ctx.report) return;
    const name = typeOf(argument);
    if (name.kind !== 'literal' || typeof name.value !== 'string') return;
    const field = fieldOf(itemType(state.typeOf('arrayData') ?? ANY), name.value);
    if (field.found) return;
    const suggestions = findSimilar(name.value, field.names);
    const hint =
      suggestions.length > 0
        ? `. Did you mean: ${suggestions.join(', ')}?`
        : ` (they have: ${field.names.join(', ') || 'no fields'})`;
    ctx.report({
      severity: 'warning',
      node: isInDocument(argument, node) ? argument : node,
      code: diagnosticCode('unknown-field'),
      message: `The items have no field '${name.value}'${hint}`,
      suggestions,
    });
  }

  /** Apply one registry operation, reporting or requiring its unmet dependencies first. */
  private applyOperation(
    operation: string,
    node: AstNode,
    state: OperationDataTracker,
    ctx: WalkContext,
    args?: readonly Expression[]
  ): void {
    const problem = misplaced(operation, ctx.place);
    if (problem) {
      ctx.report?.({
        severity: 'error',
        node,
        property: isOperationCall(node) ? 'operationName' : undefined,
        code: diagnosticCode('operation-place'),
        message: `'${operation}' ${problem}`,
      });
    }
    for (const property of state.missingDependencies(operation)) {
      this.unmet(property, node, state, ctx, {
        code: diagnosticCode('missing-dependency'),
        requirement: { property, operation, action: ctx.owner },
        message: `Property '${property}' is not available - ensure it is created by a previous operation${providerHint(property)}`,
      });
    }
    this.checkDependencyValues(operation, node, state, ctx);
    this.checkSearch(operation, node, state, ctx, args);
    if (operation === 'tween' && ctx.entry && !problem) {
      const has = (side: string) =>
        isGiven(argumentFor(operation, side, args ?? [])) || state.typeOf(side) !== undefined;
      if (!has('from') && !has('to')) {
        ctx.report?.({
          severity: 'error',
          node,
          property: isOperationCall(node) ? 'operationName' : undefined,
          code: diagnosticCode('missing-dependency'),
          message: "'tween' needs 'from', 'to' or both, and gets neither",
        });
      }
    }
    if (args) {
      this.checkNames(operation, args, state, ctx);
      this.checkItemField(operation, node, state, ctx, args);
    }
    if (args && applyDynamicOutputs(operation, args, state, node)) return;
    state.processOperation(
      operation,
      parameter => typeOf(argumentFor(operation, parameter, args ?? [], node)),
      node
    );
    if (operation === 'selectElement' && args) {
      const selector = typeOf(argumentFor(operation, 'selector', args));
      state.assume('selectedElement', elementOf(selector.kind === 'literal' && selector.value));
    }
    if (operation === 'getFormData' && this.env.formData) {
      state.assume('formData', this.env.formData(state.typeOf('selectedElement')));
    }
    const item = operation in ITEM_FIELDS ? itemType(state.typeOf('arrayData') ?? ANY) : ANY;
    if (item.kind !== 'any') {
      if (operation === 'findInArray') state.assume('foundItem', item);
      if (operation === 'filterArray') state.assume('filteredArray', listOf(item));
      if (operation === 'sortArray') state.assume('sortedArray', listOf(item));
    }
    if (operation === 'getAttributesFromElement' && args) {
      const names = literalStrings(args[0]);
      if (names) {
        const fields = names.map(name => [name, { type: ANY, optional: true }]);
        state.assume('attributeValues', { kind: 'object', fields: Object.fromEntries(fields) });
      }
    }
    if (operation === 'getQueryParams' && args) {
      const defaults = typeOf(args[0]);
      if (defaults.kind === 'object' && defaults.fields) {
        // An address can have others, and a parameter is a text there
        const texts = Object.keys(defaults.fields).map(name => [name, { type: ANY }]);
        const fields = Object.fromEntries(texts);
        state.assume('queryParams', { kind: 'object', fields, open: true, isNamed: true });
      }
    }
    if (operation === 'loadJson' && args) {
      state.assume('json', loadedJsonType(argumentFor(operation, 'url', args), node));
    }
  }

  /**
   * An unavailable property: erased on this path (always an error), missing in
   * an entry body (error), or a requirement of the action being analysed.
   */
  private unmet(
    property: string,
    node: AstNode,
    state: OperationDataTracker,
    ctx: WalkContext,
    problem: { code: DataflowCode; message: string; requirement: Requirement }
  ): void {
    // In an action the caller may have set it, so there an operation that clears it does erase it
    const erasure =
      state.findErasurePoint(property) ?? (ctx.entry ? undefined : state.findClearing(property));
    if (erasure) {
      ctx.report?.({
        severity: 'error',
        node,
        property: isOperationCall(node) ? 'operationName' : undefined,
        code: diagnosticCode('erased-property-access'),
        message: `Property '${property}' is not available - it was erased by operation '${erasure.operation}'`,
      });
      return;
    }
    if (ctx.entry) {
      ctx.report?.({
        severity: 'error',
        node,
        property: isOperationCall(node) ? 'operationName' : undefined,
        code: problem.code,
        message: problem.message,
      });
      return;
    }
    const known = ctx.requires?.get(property);
    if (ctx.requires && (!known || known.read)) {
      ctx.requires.set(property, problem.requirement);
    }
    // Assumed provided by the caller from here on
    state.assume(property);
  }

  private calleeOf(call: OperationCall): ActionDefinition | undefined {
    const ref = call.operationName?.ref;
    if (isActionDefinition(ref)) return ref;
    const name = getOperationCallName(call);
    // Unified call syntax: actions first; an unlinked call may still name an action
    if (name === 'addController' || hasOperation(name, call)) return undefined;
    return this.env.resolveAction(call, name);
  }

  /**
   * The contract of `key`, computed together with every action reachable from it
   * by fixed-point iteration (requirement sets only grow, so it terminates, also
   * for recursive calls).
   */
  private contractOf(key: ContractKey): Map<string, Requirement> {
    const id = this.idOf(key);
    if (this.settled.has(id) || this.inProgress.has(id)) return this.getContract(key)!;

    const component = this.reachableFrom(key).filter(k => !this.settled.has(this.idOf(k)));
    for (const k of component) {
      if (!this.getContract(k)) this.setContract(k, new Map());
      this.inProgress.add(this.idOf(k));
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const k of component) {
        const before = this.getContract(k)!;
        const after = this.computeContract(k);
        if (needs(after) !== needs(before)) {
          this.setContract(k, after);
          changed = true;
        }
      }
    }
    for (const k of component) {
      this.inProgress.delete(this.idOf(k));
      this.settled.add(this.idOf(k));
    }
    return this.getContract(key)!;
  }

  private computeContract(key: ContractKey): Map<string, Requirement> {
    const requires = new Map<string, Requirement>();
    this.walk(bodyOf(key.action, key.phase), this.initialState(key.action), {
      entry: false,
      endBlock: key.phase === 'end',
      place: 'action',
      owner: key.action.name,
      requires,
    });
    return requires;
  }

  /** `key` and every action/phase its bodies call, transitively (controller lists excluded). */
  private reachableFrom(key: ContractKey): ContractKey[] {
    const found = new Map<string, ContractKey>();
    const visit = (k: ContractKey) => {
      const id = this.idOf(k);
      if (found.has(id)) return;
      found.set(id, k);
      for (const call of callsIn(bodyOf(k.action, k.phase))) {
        const callee = this.calleeOf(call);
        if (!callee) continue;
        // Calls in an end block end endable callees (as walkCall does)
        const phase = k.phase === 'end' && isEndableActionDefinition(callee) ? 'end' : 'start';
        visit({ action: callee, phase });
      }
    };
    visit(key);
    return [...found.values()];
  }

  private idOf(key: ContractKey): string {
    let id = this.keyIds.get(key.action);
    if (id === undefined) {
      id = this.keyIds.size;
      this.keyIds.set(key.action, id);
    }
    return `${id}:${key.phase}`;
  }

  private getContract(key: ContractKey): Map<string, Requirement> | undefined {
    return this.contracts.get(key.action)?.get(key.phase);
  }

  private setContract(key: ContractKey, requires: Map<string, Requirement>): void {
    let phases = this.contracts.get(key.action);
    if (!phases) {
      phases = new Map();
      this.contracts.set(key.action, phases);
    }
    phases.set(key.phase, requires);
  }
}

/** Grows with each requirement, and when one that is only read turns out to be necessary */
const needs = (contract: ReadonlyMap<string, Requirement>): number =>
  [...contract.values()].reduce((sum, { read }) => sum + (read ? 1 : 2), 0);

/** The action `action`, started at `node`, reads a property that it does not get there */
const notSet = (node: AstNode, action: string, property: string): DataflowDiagnostic => ({
  severity: 'warning',
  node,
  ...(isOperationCall(node) && { property: 'operationName' }),
  code: diagnosticCode('operation-data-not-set'),
  message: `Action '${action}' reads '$operationdata.${property}', which has no value here${providerHint(property)}`,
});

/** The type of the element that a selector finds, when that is known */
const elementOf = (selector: unknown): Type => ({
  kind: 'runtime',
  name: 'jQuery',
  ...(typeof selector === 'string' && { selector }),
});

/** Whether the action around `node` has a parameter `name` */
const isParameterAt = (node: AstNode, name: string): boolean =>
  AstUtils.getContainerOfType(
    node,
    (each): each is ActionDefinition | EventActionDefinition =>
      isActionDefinition(each) || isEventActionDefinition(each)
  )?.parameters.some(parameter => parameter.name === name) ?? false;

/** The parameter that names a field of the items of `arrayData` */
const ITEM_FIELDS: Readonly<Record<string, string>> = {
  findInArray: 'findProperty',
  filterArray: 'filterProperty',
  sortArray: 'sortProperty',
};

const isInDocument = (node: AstNode, other: AstNode): boolean =>
  AstUtils.findRootNode(node) === AstUtils.findRootNode(other);

/** In an `if`, or next to `||` or `&&`: the author can have thought of it being absent */
const isGuarded = (node: AstNode): boolean =>
  AstUtils.getContainerOfType(node, isIfStatement) !== undefined ||
  AstUtils.getContainerOfType(
    node,
    (each): each is BinaryExpression => isBinaryExpression(each) && /^(?:\|\||&&)$/.test(each.op)
  ) !== undefined;

const isGiven = (argument: Expression | undefined): boolean =>
  argument !== undefined && !isNullLiteral(argument);

/** The argument for the parameter `name` of a built-in operation */
function argumentFor(
  operation: string,
  name: string,
  args: readonly Expression[],
  context?: AstNode
): Expression | undefined {
  const index =
    getOperationSignature(operation, context)?.parameters.findIndex(p => p.name === name) ?? -1;
  return index >= 0 ? args[index] : undefined;
}

/** The type of each field of an object literal, by its name */
const fieldTypes =
  (expression: Expression | undefined) =>
  (name: string): Type =>
    isObjectLiteral(expression)
      ? typeOf(expression.properties.find(({ key }) => String(key) === name)?.value)
      : ANY;

function entryContext(
  owner: string,
  endBlock: boolean,
  report: (d: DataflowDiagnostic) => void,
  place: OperationPlace = endBlock ? 'end' : 'start'
): WalkContext {
  return { entry: true, endBlock, place, owner, report };
}

function phasesOf(action: ActionDefinition): ActionPhase[] {
  return isEndableActionDefinition(action) ? ['start', 'end'] : ['start'];
}

function bodyOf(action: ActionDefinition, phase: ActionPhase): readonly OperationStatement[] {
  if (isEndableActionDefinition(action)) {
    return phase === 'end' ? action.endOperations : action.startOperations;
  }
  return phase === 'start' ? action.operations : [];
}

/** Operation and action calls in `statements`, nested if/for bodies included. */
function callsIn(statements: readonly OperationStatement[]): OperationCall[] {
  const calls: OperationCall[] = [];
  for (const statement of statements) {
    for (const node of AstUtils.streamAst(statement)) {
      if (isOperationCall(node)) calls.push(node);
    }
  }
  return calls;
}

function usedBy(requirement: Requirement): string {
  return requirement.action
    ? `used by ${requirement.operation} in '${requirement.action}'`
    : `used by ${requirement.operation}`;
}

function providerHint(property: string): string {
  const providers = findOperationsWithOutput(property).map(op => op.systemName);
  return providers.length > 0 ? ` (for example with ${providers.slice(0, 3).join(' or ')})` : '';
}

/** Keys of an object literal, or undefined when `expr` is not one. */
function literalObjectKeys(expr: Expression | undefined): string[] | undefined {
  return isObjectLiteral(expr) ? expr.properties.map(p => String(p.key)) : undefined;
}

/** String elements of an array literal, or undefined when `expr` is not an all-string literal. */
function literalStrings(expr: Expression | undefined): string[] | undefined {
  if (!isArrayLiteral(expr)) return undefined;
  const elements = (expr as ArrayLiteral).elements;
  return elements.every(isStringLiteral) ? elements.map(e => e.value) : undefined;
}

/**
 * Operations whose outputs are their arguments' keys (spec 047 decision 3):
 * literal keys are modelled, anything else makes the state unknown. Returns
 * true when `operation` was handled here.
 */
function applyDynamicOutputs(
  operation: string,
  args: readonly Expression[],
  state: OperationDataTracker,
  node: AstNode
): boolean {
  const arg = (name: string) => argumentFor(operation, name, args);

  switch (operation) {
    case 'setOperationData': {
      const keys = literalObjectKeys(arg('properties'));
      const override = arg('override');
      if (!keys || (override !== undefined && !isBooleanLiteral(override))) {
        state.markUnknown();
      } else if (isBooleanLiteral(override) && override.value) {
        state.replaceWith(operation, keys, fieldTypes(arg('properties')));
      } else {
        state.addProperties(operation, keys, fieldTypes(arg('properties')));
      }
      return true;
    }
    case 'evaluate': {
      const keys = literalObjectKeys(arg('expressions'));
      if (keys) state.addProperties(operation, keys, () => ANY);
      else state.markUnknown();
      return true;
    }
    case 'setData': {
      const keys = literalObjectKeys(arg('properties'));
      if (!keys) {
        state.markUnknown();
        return true;
      }
      // Only `$operationdata.<key>` targets write operationData
      for (const key of keys) {
        const [scope, name, ...rest] = key.split('.');
        if (rest.length > 0) state.forgetFields();
        if (scope.toLowerCase() !== '$operationdata' || name === undefined) continue;
        const type = rest.length > 0 ? () => ANY : () => fieldTypes(arg('properties'))(key);
        state.addProperties(operation, [name], type);
      }
      return true;
    }
    case 'addGlobalsToOperation': {
      const names = literalStrings(arg('globalProperties'));
      const globalType = (name: string) => sharedType(node, 'globaldata', name, typeOf) ?? ANY;
      if (names) state.addProperties(operation, names, globalType);
      else state.markUnknown();
      return true;
    }
    case 'removePropertiesFromOperationData': {
      const names = literalStrings(arg('propertyNames'));
      if (names) state.removeProperties(operation, names);
      else state.markUnknown();
      return true;
    }
    case 'clearOperationData': {
      const properties = arg('properties');
      if (properties === undefined) {
        state.clearAll(operation);
      } else {
        const names = literalStrings(properties);
        if (names) state.removeProperties(operation, names);
        else state.markUnknown();
      }
      return true;
    }
    default:
      return false;
  }
}
