/**
 * OperationDataTracker - Track operationData properties through operation sequences
 *
 * T254: This class simulates the operationData object state as operations execute,
 * tracking which properties are available at each point in the sequence.
 *
 * See Constitution Principle XII: Eligius Architecture Understanding for details
 * on how operationData works in Eligius.
 *
 * Key Concepts:
 * - operationData: Object passed between operations containing user config and operation outputs
 * - Outputs: Properties added by operations (e.g., selectElement adds 'selectedElement')
 * - Dependencies: Properties operations expect to find (must exist before operation runs)
 * - Erased: Properties consumed and deleted by operations (marked erased: true in metadata)
 */

import type { AstNode } from 'langium';
import { getOperationSignature } from './compiler/operations/index.js';
import { outputType } from './typing/signature-types.js';
import { ANY, members, type Type, union } from './typing/types.js';

/** See `OperationDataTracker.cleared`. Never changed, so clones share it. */
interface Cleared {
  /** By name: the operation that cleared it */
  readonly properties: ReadonlyMap<string, string>;
  /** The operation that cleared everything, except what was set after it */
  readonly all: { readonly operation: string; readonly except: ReadonlySet<string> } | undefined;
}

const withSet = ({ properties, all }: Cleared, property: string): Cleared => ({
  properties: new Map([...properties].filter(([name]) => name !== property)),
  all: all && { ...all, except: new Set([...all.except, property]) },
});

/** After a join a property is there only when both sides have it */
const clearedInEither = (a: Cleared, b: Cleared): Cleared => ({
  properties: new Map([...a.properties, ...b.properties]),
  all:
    a.all && b.all
      ? { ...a.all, except: new Set([...a.all.except].filter(name => b.all?.except.has(name))) }
      : (a.all ?? b.all),
});

/**
 * Tracks which properties are available on operationData at a given point
 * in an operation sequence.
 */
export class OperationDataTracker {
  /**
   * Set of property names currently available on operationData.
   * Properties are tracked as simple strings (e.g., 'selectedElement', 'actionInstance').
   */
  private availableProperties: Set<string> = new Set();

  /**
   * What each property can be that is there on at least one path (spec 070). A property that is not
   * in here was never set, or is erased on every path.
   */
  private types: Map<string, Type> = new Map();

  /** True after host code ran that can set anything, whatever {@link availableProperties} says */
  private uncertain = false;

  /**
   * True once an operation changed operationData in a way that cannot be known
   * statically (e.g. `setOperationData` with a non-literal argument). Any
   * property may then be present, so no dependency is reported as missing.
   */
  private unknown = false;

  /**
   * True after `break` / `continue`: nothing here runs, so nothing is missing,
   * and a join takes the other side as it is.
   */
  private unreachable = false;

  /**
   * What an operation cleared that was not known to be there: in an action the caller may have set
   * it. Not for what was set again since.
   */
  private cleared: Cleared = { properties: new Map(), all: undefined };

  /**
   * History of property additions/removals for debugging and error messages.
   */
  private history: Array<{
    operation: string;
    action: 'added' | 'removed';
    property: string;
  }> = [];

  /**
   * Process an operation and update operationData state.
   *
   * Simulates what happens to operationData when an operation executes:
   * 1. Check dependencies exist (properties operation expects to find)
   * 2. Track non-erased parameters (stay on operationData for subsequent operations)
   *    and remove erased ones (Eligius deletes them after use, including a value
   *    an earlier operation left under the same name; recorded as an erasure)
   * 3. Track outputs (properties operation produces)
   *
   * Note: Erased parameters are never added, so a plain `addClass("foo")` does
   * not make `className` available to later operations.
   *
   * Example sequence:
   *   selectElement("#el")  → Outputs: selectedElement (tracked)
   *   addClass("foo")       → Parameter className (erased: true, NOT tracked)
   *                         → Dependency: selectedElement (validated, still available)
   *   removeClass("bar")    → Can still use selectedElement (not erased by addClass)
   *
   * @param operationName - Name of the operation being executed
   * @param given - The type of the value that a parameter gets
   * @param context - The call: a host operation is found by the program around it
   * @returns Array of missing dependencies (empty if all dependencies satisfied)
   */
  processOperation(
    operationName: string,
    given: (parameter: string) => Type = () => ANY,
    context?: AstNode
  ): string[] {
    const signature = getOperationSignature(operationName, context);
    if (!signature) {
      // Unknown operation - can't validate (should be caught by other validators)
      return [];
    }

    // Step 1: Check dependencies (properties operation expects to find on operationData)
    const missingDependencies = this.missingDependencies(operationName);

    // Step 2: Parameters.
    // - Not erased: the value stays on operationData for subsequent operations.
    // - Erased: Eligius deletes the property after the operation runs. That also
    //   removes a value an EARLIER operation left under the same name (e.g.
    //   createElement outputs 'template', setElementContent erases its
    //   'template' parameter), so it is removed and recorded as an erasure.
    for (const param of signature.parameters) {
      if (!param.erased) {
        this.add(operationName, param.name, given(param.name));
      } else {
        this.remove(operationName, param.name);
      }
    }

    // Step 3: Outputs (properties the operation produces). An output marked
    // erased is deleted after execution, so it never reaches later operations.
    for (const output of signature.outputs) {
      if (output.erased) {
        this.remove(operationName, output.name);
      } else {
        this.add(operationName, output.name, outputType(signature, output.name));
      }
    }

    return missingDependencies;
  }

  /**
   * The dependencies of `operationName` that are not available, without
   * changing the state. Empty when the state is unknown.
   */
  missingDependencies(operationName: string): string[] {
    const signature = getOperationSignature(operationName);
    if (!signature || this.unknown || this.unreachable) {
      return [];
    }
    return signature.dependencies
      .map(dep => dep.name)
      .filter(name => !this.availableProperties.has(name));
  }

  /**
   * Make `property` available without recording a history entry: an action's
   * parameters, and requirements assumed to be provided by its callers.
   */
  assume(property: string, type: Type = ANY): void {
    this.availableProperties.add(property);
    this.types.set(property, type);
    this.cleared = withSet(this.cleared, property);
  }

  /** Add properties written by an operation with dynamic outputs (e.g. setOperationData). */
  addProperties(
    operation: string,
    properties: readonly string[],
    typeOf: (property: string) => Type = () => ANY
  ): void {
    for (const property of properties) {
      this.add(operation, property, typeOf(property));
    }
  }

  /** Remove properties deleted by an operation (recorded as erasures). */
  removeProperties(operation: string, properties: readonly string[]): void {
    for (const property of properties) {
      this.remove(operation, property);
    }
    this.cleared = {
      ...this.cleared,
      properties: new Map([
        ...this.cleared.properties,
        ...properties.map(property => [property, operation] as const),
      ]),
    };
  }

  /** Replace the whole state with `properties` (setOperationData with override). */
  replaceWith(
    operation: string,
    properties: readonly string[],
    typeOf?: (property: string) => Type
  ): void {
    this.clearAll(operation);
    this.addProperties(operation, properties, typeOf);
  }

  /** Remove every property (clearOperationData without a property list). */
  clearAll(operation: string): void {
    this.removeProperties(operation, Array.from(this.availableProperties));
    this.cleared = { properties: new Map(), all: { operation, except: new Set() } };
    this.unknown = false;
    this.uncertain = false;
    this.types = new Map();
  }

  /** Mark the state as statically unknown (see {@link unknown}). */
  markUnknown(): void {
    this.unknown = true;
  }

  /** Whether the state is statically unknown (any property may be present). */
  isUnknown(): boolean {
    return this.unknown;
  }

  /** Mark the state as one that is never reached (see {@link unreachable}). */
  markUnreachable(): void {
    this.unreachable = true;
  }

  private add(operation: string, property: string, type: Type): void {
    this.availableProperties.add(property);
    this.types.set(property, type);
    this.cleared = withSet(this.cleared, property);
    this.history.push({ operation, action: 'added', property });
  }

  /** Remove `property` if present, recording the erasure; a no-op otherwise. */
  private remove(operation: string, property: string): void {
    this.types.delete(property);
    if (this.availableProperties.delete(property)) {
      this.history.push({ operation, action: 'removed', property });
    }
  }

  /**
   * Check if a property is currently available on operationData.
   */
  hasProperty(propertyName: string): boolean {
    return this.unknown || this.unreachable || this.availableProperties.has(propertyName);
  }

  /**
   * What `property` can be here; undefined when it is certain that nothing is there, on any path.
   */
  typeOf(property: string): Type | undefined {
    if (this.unknown || this.uncertain || this.unreachable) return ANY;
    return this.types.get(property);
  }

  /** Whether `property` is set on one of the ways to here, and not on another */
  isOnlySometimesSet(property: string): boolean {
    const isKnown = !this.unknown && !this.uncertain && !this.unreachable;
    return isKnown && this.types.has(property) && !this.availableProperties.has(property);
  }

  /** Every name that is there on at least one path */
  names(): string[] {
    return [...this.types.keys()];
  }

  /** Host code ran, which can set and change every property */
  markUncertain(): void {
    this.uncertain = true;
  }

  /** A field of some object was written: the fields of an object are no longer certain */
  forgetFields(): void {
    for (const [property, type] of this.types) {
      if (members(type).some(({ kind }) => kind === 'object' || kind === 'list')) {
        this.types.set(property, ANY);
      }
    }
  }

  private addType(property: string, type: Type): void {
    const own = this.types.get(property);
    this.types.set(property, own ? union([own, type]) : type);
  }

  /**
   * For the next round of a loop: what the properties were before it, they can still be. Gives the
   * types as one text, to see whether another round can show something new.
   */
  joinTypes(other: OperationDataTracker): string {
    this.uncertain = this.uncertain || other.uncertain;
    for (const [property, type] of other.types) this.addType(property, type);
    return JSON.stringify([...this.types].sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  /** The types did not settle: nothing is known of any property */
  forgetTypes(): void {
    for (const property of this.types.keys()) this.types.set(property, ANY);
  }

  /**
   * Get all currently available properties.
   */
  getAvailableProperties(): string[] {
    return Array.from(this.availableProperties);
  }

  /**
   * Get the history of property changes (for debugging/error messages).
   */
  getHistory(): Array<{
    operation: string;
    action: 'added' | 'removed';
    property: string;
  }> {
    return [...this.history];
  }

  /**
   * Find which operation erased a given property (for error messages): the
   * most recent erasure recorded for it. Returns undefined if the property was
   * never erased (it was simply never created).
   */
  findErasurePoint(propertyName: string): { operation: string } | undefined {
    for (let i = this.history.length - 1; i >= 0; i--) {
      const entry = this.history[i];
      if (entry.action === 'removed' && entry.property === propertyName) {
        return { operation: entry.operation };
      }
    }
    return undefined;
  }

  /**
   * The operation that cleared a property which was not known to be there, and is not set since
   * (see {@link cleared}).
   */
  findClearing(propertyName: string): { operation: string } | undefined {
    const { properties, all } = this.cleared;
    const operation =
      properties.get(propertyName) ?? (all?.except.has(propertyName) ? undefined : all?.operation);
    return operation === undefined ? undefined : { operation };
  }

  /**
   * Clone the tracker (useful for control flow branches).
   */
  clone(): OperationDataTracker {
    const cloned = new OperationDataTracker();
    cloned.availableProperties = new Set(this.availableProperties);
    cloned.history = [...this.history];
    cloned.unknown = this.unknown;
    cloned.types = new Map(this.types);
    cloned.uncertain = this.uncertain;
    cloned.cleared = this.cleared;
    cloned.unreachable = this.unreachable;
    return cloned;
  }

  /**
   * Merge another tracker's state (useful for control flow joins).
   * Only includes properties available in BOTH trackers (intersection).
   */
  merge(other: OperationDataTracker): void {
    if (other.unreachable) return;
    if (this.unreachable) {
      this.availableProperties = new Set(other.availableProperties);
      this.history = [...other.history];
      this.unknown = other.unknown;
      this.types = new Map(other.types);
      this.uncertain = other.uncertain;
      this.cleared = other.cleared;
      this.unreachable = false;
      return;
    }
    // Properties available after if/else: only those available in BOTH branches
    const intersection = new Set<string>();
    for (const prop of Array.from(this.availableProperties)) {
      if (other.availableProperties.has(prop)) {
        intersection.add(prop);
      }
    }
    this.availableProperties = intersection;
    // Unknown in either branch: any property may be present after the join.
    this.unknown = this.unknown || other.unknown;
    this.uncertain = this.uncertain || other.uncertain;
    for (const [property, type] of other.types) this.addType(property, type);

    this.cleared = clearedInEither(this.cleared, other.cleared);

    // Merge histories. Branch trackers are clones of the same pre-branch
    // tracker, so they share its history entries (same objects) as a prefix:
    // append only the other branch's own entries, not the shared prefix again.
    let shared = 0;
    while (
      shared < this.history.length &&
      shared < other.history.length &&
      this.history[shared] === other.history[shared]
    ) {
      shared++;
    }
    this.history.push(...other.history.slice(shared));
  }
}
