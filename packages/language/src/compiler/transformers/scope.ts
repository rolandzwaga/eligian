/**
 * Scope context for AST transformation.
 *
 * Extracted verbatim from `ast-transformer.ts` as part of the W2 decomposition
 * (CODE_ANALYSIS). Tracks how references are resolved during transformation and
 * carries the per-compilation constant maps.
 */
import type { OperationStatement } from '../../generated/ast.js';
import { constantValueType, systemConstantKey } from '../expression-evaluator.js';
import type { ConstantMap } from '../types/constant-folding.js';
import type { JsonValue } from '../types/eligius-ir.js';
import type { RuntimeConcatCollector } from './runtime-values.js';

/**
 * Scope Context - Track transformation context for reference resolution
 *
 * Used to determine how to resolve references:
 * - Bare identifiers → action parameters (when inActionBody=true)
 * - @@identifier → system context properties (with loop variable aliasing)
 * - @identifier → user variables (context.variables.*)
 *
 * Also tracks action-scoped constants for inlining optimization.
 */
export interface ScopeContext {
  /** Are we currently inside an action body? */
  inActionBody: boolean;
  /** Available action parameters (for bare identifier resolution) */
  actionParameters: string[];
  /**
   * The `for` loops around the code, the innermost last. The item of the innermost
   * one is `$scope.currentItem`; that of an outer one is read from the variable it
   * is saved in, because every loop has its own `currentItem`.
   */
  loops: readonly LoopScope[];
  /** Action-scoped constants (for inlining within the current scope) */
  scopedConstants: ConstantMap;
  /**
   * Program-level constants for the compilation in progress (B3).
   *
   * Carried on the scope — rather than a module-level singleton — so that
   * concurrent `transformAST` calls (e.g. overlapping language-server
   * compilations) never clobber each other's constant maps. Every derived
   * scope copies this reference from its parent; root scopes receive the map
   * built once per `transformAST` invocation.
   */
  programConstants: ConstantMap;
  /** Event action parameter indices (Feature 028 - T019) */
  eventActionParameters?: Map<string, number>;
  /**
   * Called action name → the name that action is emitted under (the
   * `requestAction` systemName). Set for library action bodies, whose helpers
   * are emitted under library-qualified names; names absent from the map are
   * requested by the name they are called by.
   */
  actionSystemNames?: ReadonlyMap<string, string>;
  /**
   * Collector for runtime string concatenations (`"#" + id`) of the statement
   * being transformed. Set only where the statement transformer lowers them
   * (operation and action call arguments, action-level consts); without it a
   * runtime concatenation is a compile error. See runtime-values.ts.
   */
  runtimeConcats?: RuntimeConcatCollector;
  /** Statements that compile to nothing here: what the end of a loop event has no use for. */
  leaveOut?: ReadonlySet<OperationStatement>;
}

/** One runtime loop: `for (<itemName> in …)`. */
export interface LoopScope {
  readonly itemName: string;
  /** The action variable that holds the item for the loops inside this one. */
  readonly savedAs: string;
}

/** The names under which `@@…` gives the state of the innermost loop. */
const LOOP_STATE = ['currentItem', 'loopIndex', 'loopLength'] as const;

/**
 * The item, index and length of a `stagger` as compile-time constants: it has no
 * loop at runtime, so `@@item`, `@@currentItem`, `@@loopIndex` and `@@loopLength`
 * fold to their values, in arguments and in conditions.
 */
export const staggerConstants = (item: JsonValue, index: number, length: number): ConstantMap =>
  new Map(
    Object.entries({ item, currentItem: item, loopIndex: index, loopLength: length }).map(
      ([name, value]) => [systemConstantKey(name), { name, value, type: constantValueType(value) }]
    )
  );

/** The scope of the body of a `for` loop inside `scope`. */
export const enterLoop = (scope: ScopeContext, itemName: string): ScopeContext => ({
  ...scope,
  loops: [...scope.loops, { itemName, savedAs: `__eligian_loop${scope.loops.length}_${itemName}` }],
  // A copy, so constants of the loop do not leak out. The loop has its own item,
  // index and length, which hide those of a stagger around it.
  scopedConstants: new Map(
    [...scope.scopedConstants].filter(
      ([key]) => ![...LOOP_STATE, itemName].some(name => key === systemConstantKey(name))
    )
  ),
});

/**
 * Create an empty scope context.
 *
 * @param programConstants - Program-level constant map for this compilation
 *   (B3). Defaults to an empty map for the rare call sites that transform
 *   expressions with no enclosing program (and for tests).
 */
export function createEmptyScope(programConstants: ConstantMap = new Map()): ScopeContext {
  return {
    inActionBody: false,
    actionParameters: [],
    loops: [],
    scopedConstants: new Map(),
    programConstants,
  };
}

/**
 * Event Action Parameter Context (Feature 028 - T017)
 *
 * Maps parameter names to their indices in the eventArgs array.
 * Used during event action transformation to resolve parameter references.
 */
export interface EventActionContext {
  parameters: Map<string, number>;
}

/**
 * Create Parameter Context (Feature 028 - T017)
 *
 * Builds a parameter index map from an array of parameter names.
 * Each parameter is assigned its zero-based index in the array.
 *
 * @param params - Array of parameter names
 * @returns EventActionContext with parameter→index mapping
 */
export function createParameterContext(params: string[]): EventActionContext {
  const parameters = new Map<string, number>();
  params.forEach((name, index) => {
    parameters.set(name, index);
  });
  return { parameters };
}
