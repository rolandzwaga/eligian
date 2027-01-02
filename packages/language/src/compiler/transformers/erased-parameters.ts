/**
 * Keeping action parameters alive across the operations of a statement.
 *
 * An action's parameters live in its operationData under their own names
 * (`action reveal(selector)` reads `$operationdata.selector`), and so do the
 * inputs of every operation. An operation can take a parameter away in two ways:
 *
 * - it erases one of its own properties after it ran (`@erased`: selectElement
 *   removes `selector`), a bare `clearOperationData()` included;
 * - its configured data is merged over the operation data before it runs, so a
 *   property with the name of a parameter overwrites it, also when the operation
 *   itself reads the parameter (`if (expression)` is `when({ expression:
 *   "$operationdata.expression" })`).
 *
 *   action twice(selector) [
 *     selectElement(selector) addClass("on")    // erases `selector`
 *     selectElement(selector) removeClass("on") // runtime error: no selector
 *   ]
 *
 * The operations that the compiler adds itself (`setOperationData`,
 * `concatenateStrings`, `setVariable`, `requestAction`) do the same. So the
 * parameter is copied to a private name before the operations that take it away,
 * later operations of the statement read the copy, and it is put back after them
 * when the block still uses it (later in the same start / end block, or anywhere
 * in an enclosing loop).
 *
 * The parameters of an event action are in one property, `eventArgs`, which `broadcastEvent` has as
 * an input of its own. That one is kept the same way, for all of them together.
 *
 * An operation can also find a parameter that it must not use: `createElement("span")` takes `text`
 * from the operation data when it is there. Such a parameter is cleared before the operation
 * (left-out-inputs.ts), and kept like one that the operation takes away.
 *
 * Copying is done by `setOperationData`, which has the inputs `properties` and
 * `override` itself, so parameters with these names cannot be copied that way.
 * A call passes them under their private name as well ({@link withPrivateCopies}).
 */
import { type AstNode, AstUtils } from 'langium';
import {
  isActionDefinition,
  isEventActionDefinition,
  isForStatement,
  isParameterReference,
  isPropertyChainReference,
} from '../../generated/ast.js';
import { replaceChains } from '../../utils/condition-text.js';
import { getOperationSignature } from '../operations/index.js';
import type { JsonValue, OperationConfigIR } from '../types/eligius-ir.js';
import type { OperationOrigin } from '../types/operation-origin.js';
import type { ScopeContext } from './scope.js';

/** The property of the operation data that has the parameters of an event action. */
const EVENT_ARGUMENTS = 'eventArgs';

/** Where a parameter is kept while an operation takes it away. */
export const preservedParameterKey = (name: string) => `__eligian_param_${name}`;

/** Parameters that `setOperationData` cannot copy: they have the names of its own inputs. */
const PASSED_TWICE: ReadonlySet<string> = new Set(['properties', 'override']);

/** The data of an action call, with a private copy of the parameters that need one. */
export const withPrivateCopies = (data: Record<string, JsonValue>): Record<string, JsonValue> => ({
  ...data,
  ...Object.fromEntries(
    Object.entries(data)
      .filter(([name]) => PASSED_TWICE.has(name))
      .map(([name, value]) => [preservedParameterKey(name), value])
  ),
});

/**
 * Parameters that an action call may not leave to the caller's operation data
 * when it forwards them under the same name: the operations of the call itself
 * have an input or an output with that name.
 */
const TAKEN_BY_CALLS: ReadonlySet<string> = new Set([
  ...PASSED_TWICE,
  'systemName',
  'actionInstance',
  'actionOperationData',
  'strings',
  'separator',
]);

/**
 * Whether an action call can leave out `value` for the parameter `name`: it
 * forwards the caller's parameter of the same name, which startAction merges
 * into the called action's data.
 */
export const isForwardedByCall = (name: string, value: JsonValue, scope: ScopeContext): boolean =>
  scope.inActionBody && value === `$operationdata.${name}` && !TAKEN_BY_CALLS.has(name);

/**
 * `data` without the properties that forward the action parameter of the same
 * name (`$operationdata.<key>` for the key `<key>`): the operation finds the
 * parameter in the operation data, and the configured chain would overwrite it.
 * A parameter under another name (`selectElement(target)`) stays, since the
 * operation reads its own key.
 */
export const withoutForwardedParameters = (
  data: Record<string, JsonValue>,
  scope: ScopeContext
): Record<string, JsonValue> =>
  scope.inActionBody
    ? Object.fromEntries(
        Object.entries(data).filter(([key, value]) => value !== `$operationdata.${key}`)
      )
    : data;

/** The `properties` operand of an operation, as compiled. */
const propertiesOf = (operation: OperationConfigIR): unknown =>
  (operation.operationData as { properties?: unknown } | undefined)?.properties;

/**
 * A `clearOperationData()` with no `properties`: it clears everything, the
 * action's parameters included (they live in the operation data too).
 */
const isBareClear = (operation: OperationConfigIR): boolean =>
  operation.systemName === 'clearOperationData' && propertiesOf(operation) === undefined;

/** The names among `parameters` that have another value, or none, after `operation`. */
function takenBy(operation: OperationConfigIR, parameters: readonly string[]): string[] {
  const properties = propertiesOf(operation);
  if (operation.systemName === 'clearOperationData') {
    // A literal list clears those names; anything else may clear every parameter
    return Array.isArray(properties)
      ? parameters.filter(name => name === 'properties' || properties.includes(name))
      : [...parameters];
  }
  const signature = getOperationSignature(operation.systemName);
  const taken = new Set<string>([
    ...Object.keys(operation.operationData ?? {}),
    ...(signature?.parameters ?? []).filter(p => p.erased).map(p => p.name),
    ...(signature?.outputs ?? []).filter(o => o.erased).map(o => o.name),
    ...boundBy(operation),
  ]);
  if (operation.systemName === 'requestAction' && operation.origin !== 'source') {
    taken.add('actionInstance');
  }
  return parameters.filter(name => taken.has(name));
}

/** The names a generated `setOperationData` or `evaluate` sets for the operation after it. */
const boundBy = (operation: OperationConfigIR): string[] =>
  operation.systemName === 'evaluate'
    ? Object.keys((operation.operationData?.expressions as Record<string, unknown>) ?? {})
    : operation.systemName === 'setOperationData' &&
        (operation.origin === 'param-binding' || operation.origin === 'concat')
      ? Object.keys((propertiesOf(operation) as Record<string, unknown> | undefined) ?? {})
      : [];

/** `data` with every read of the parameters `names` turned into a read of their private copy. */
function readCopies(
  operation: OperationConfigIR,
  names: readonly string[]
): { readonly operation: OperationConfigIR; readonly read: ReadonlySet<string> } {
  const read = new Set<string>();
  const copyOf = (name: string): string | undefined => {
    if (!names.includes(name)) return undefined;
    read.add(name);
    return `$operationdata.${preservedParameterKey(name)}`;
  };
  const replaceChain = (chain: string): string =>
    chain.replace(/^\$operationdata\.([\w$-]+)/i, (text, name: string) => copyOf(name) ?? text);
  // A chain is a whole string; an expression has chains in it
  const replaceText = (text: string): string =>
    operation.systemName === 'when' || operation.systemName === 'evaluate'
      ? replaceChains(text, replaceChain)
      : replaceChain(text);
  const replace = (value: JsonValue): JsonValue => {
    if (typeof value === 'string') {
      return replaceText(value);
    }
    if (Array.isArray(value)) return value.map(replace);
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]));
    }
    return value;
  };
  const operationData = replace((operation.operationData ?? {}) as JsonValue);
  return read.size === 0
    ? { operation, read }
    : {
        operation: { ...operation, operationData: operationData as Record<string, JsonValue> },
        read,
      };
}

/**
 * A generated operation reads its optional inputs from the operation data too: a
 * parameter `separator` would end up between the parts of a concatenation, and a
 * parameter `override` would make a `setOperationData` replace everything.
 */
function withOwnOptions(
  operation: OperationConfigIR,
  parameters: readonly string[]
): OperationConfigIR {
  if (operation.origin === 'source') return operation;
  const own: Record<string, JsonValue> = {
    ...(operation.systemName === 'setOperationData' && parameters.includes('override')
      ? { override: false }
      : {}),
    ...(operation.systemName === 'concatenateStrings' && parameters.includes('separator')
      ? { separator: '' }
      : {}),
  };
  return Object.keys(own).length === 0
    ? operation
    : { ...operation, operationData: { ...own, ...operation.operationData } };
}

/** The operations of a statement that keep the parameters, and how to put those back. */
export interface KeptParameters {
  readonly operations: OperationConfigIR[];
  /** Puts back the parameters that were taken and that the block uses from `offset` on. */
  readonly restore: (offset: number) => OperationConfigIR[];
}

/** Where the source of a node ends; without a source everything counts as before it. */
export const endOf = (node: AstNode): number => node.$cstNode?.end ?? Number.POSITIVE_INFINITY;

/**
 * `operations` (compiled from `statement`, or from its head when it has a body),
 * with the parameters they take away saved before them. `from` is where the code
 * begins that runs after the operations.
 */
export function keepParameters(
  statement: AstNode,
  operations: OperationConfigIR[],
  scope: ScopeContext,
  from: number = endOf(statement)
): KeptParameters {
  const parameters =
    scope.eventActionParameters && scope.actionParameters.length > 0
      ? [EVENT_ARGUMENTS]
      : scope.actionParameters;
  if (!scope.inActionBody || parameters.length === 0 || operations.length === 0) {
    return { operations, restore: () => [] };
  }
  const passedTwice = parameters.filter(name => PASSED_TWICE.has(name));
  const sourceLocation = operations[0].sourceLocation;
  const copy = (properties: Record<string, JsonValue>, origin: OperationOrigin) =>
    withOwnOptions(
      {
        id: crypto.randomUUID(),
        systemName: 'setOperationData',
        operationData: { properties },
        sourceLocation,
        origin,
      },
      parameters
    );
  const restoreOperation = (names: readonly string[]): OperationConfigIR =>
    copy(
      Object.fromEntries(
        parameters
          // The operation itself takes the ones that are passed twice
          .filter(name => names.includes(name) || passedTwice.includes(name))
          .map(name => [name, `$operationdata.${preservedParameterKey(name)}`])
      ),
      'erased-restore'
    );

  /** Go through the operations, with the parameters in `taken` gone before the first one. */
  const walk = (alreadyTaken: readonly string[]) => {
    const taken = new Set(alreadyTaken);
    const bound = new Set<string>();
    const copied = new Set<string>();
    const result: OperationConfigIR[] = [];
    for (const original of operations) {
      const operation = withOwnOptions(original, parameters);
      const data = operation.operationData ?? {};
      const inputs = getOperationSignature(operation.systemName)?.parameters ?? [];
      const leftOut =
        operation.leftOut ?? inputs.filter(i => !i.required && !(i.name in data)).map(i => i.name);
      const unwanted = parameters.filter(name => leftOut.includes(name) && !taken.has(name));
      if (unwanted.length > 0) {
        const clear: OperationConfigIR = {
          id: crypto.randomUUID(),
          systemName: 'clearOperationData',
          operationData: { properties: unwanted },
          sourceLocation,
          origin: 'left-out',
        };
        result.push(clear);
        for (const name of takenBy(clear, parameters)) taken.add(name);
      }
      // Left out because the operation finds the parameter in the operation data
      const missing =
        operation.origin === 'source' || operation.origin === 'with'
          ? parameters.filter(
              name =>
                taken.has(name) &&
                !leftOut.includes(name) &&
                !bound.has(name) &&
                !(name in data) &&
                inputs.some(input => input.name === name)
            )
          : [];
      if (missing.length > 0) {
        result.push(restoreOperation(missing));
        for (const name of missing) {
          copied.add(name);
          taken.delete(name);
        }
        for (const name of passedTwice) taken.delete(name);
      }
      const { operation: reading, read } = readCopies(
        operation,
        parameters.filter(name => taken.has(name) || name in data)
      );
      result.push(reading);
      for (const name of read) copied.add(name);
      const binds =
        operation.origin === 'param-binding' || operation.origin === 'evaluate'
          ? boundBy(operation)
          : [];
      for (const name of takenBy(operation, parameters)) {
        taken.add(name);
        if (binds.includes(name)) bound.add(name);
        else bound.delete(name);
      }
    }
    const usedAfter = [...taken].filter(name => usedAgain(statement, name, from));
    return { result, taken, saved: [...copied, ...usedAfter], usedAfter };
  };

  const first = walk([]);
  if (operations.some(isBareClear)) {
    // A full clear would take the saved copies with it. `setOperationData` with
    // `override` replaces the whole operation data with its resolved properties:
    // everything is cleared except the parameters the block still needs. The
    // operation keeps its id and location, so the Eligian map still finds the call.
    if (first.usedAfter.length === 0) return { operations, restore: () => [] };
    const kept = Object.fromEntries(
      parameters
        .filter(name => first.usedAfter.includes(name))
        .flatMap(name => {
          const privateKey = preservedParameterKey(name);
          return PASSED_TWICE.has(name)
            ? [name, privateKey].map(key => [key, `$operationdata.${privateKey}`])
            : [[name, `$operationdata.${name}`]];
        })
    );
    return {
      operations: operations.map(operation =>
        isBareClear(operation)
          ? {
              ...operation,
              systemName: 'setOperationData',
              operationData: { properties: kept, override: true },
              origin: 'erased-save',
            }
          : operation
      ),
      restore: () => [],
    };
  }

  const saved = parameters.filter(name => first.saved.includes(name) && !PASSED_TWICE.has(name));
  // The save is a setOperationData itself, so it takes the ones that are passed twice
  const { result, taken } = saved.length > 0 && passedTwice.length > 0 ? walk(passedTwice) : first;
  const save =
    saved.length > 0
      ? [
          copy(
            Object.fromEntries(
              saved.map(name => [preservedParameterKey(name), `$operationdata.${name}`])
            ),
            'erased-save'
          ),
        ]
      : [];
  return {
    operations: [...save, ...result],
    restore: offset => {
      const names = parameters.filter(
        name => taken.has(name) && usedAgain(statement, name, offset)
      );
      return names.length > 0 ? [restoreOperation(names)] : [];
    },
  };
}

/** The operations of a statement without a body, with its parameters kept. */
export function preserveErasedParameters(
  statement: AstNode,
  operations: OperationConfigIR[],
  scope: ScopeContext
): OperationConfigIR[] {
  const kept = keepParameters(statement, operations, scope);
  return [...kept.operations, ...kept.restore(endOf(statement))];
}

/**
 * Whether the parameter `name` is used from `offset` on (default: after `statement`)
 * in its start / end block (each block starts with fresh operation data), or anywhere in a loop
 * around the statement (the next iteration uses it again).
 */
export function usedAgain(
  statement: AstNode,
  name: string,
  offset: number = endOf(statement)
): boolean {
  const action = AstUtils.getContainerOfType(
    statement,
    node => isActionDefinition(node) || isEventActionDefinition(node)
  );
  const inEventAction = isEventActionDefinition(action);
  if (!action) return false;
  let top: AstNode = statement;
  let loop: AstNode | undefined;
  for (let node: AstNode | undefined = statement.$container; node && node !== action; ) {
    if (isForStatement(node)) loop = node;
    top = node;
    node = node.$container;
  }
  if (top.$container !== action) top = statement;
  const block = (action as unknown as Record<string, unknown>)[top.$containerProperty ?? ''];
  if (!Array.isArray(block)) return false;
  for (const node of (block as AstNode[]).flatMap(s => [...AstUtils.streamAst(s)])) {
    if (!refersTo(node, name) && !(inEventAction && isParameterReference(node))) continue;
    if ((node.$cstNode?.offset ?? -1) >= offset) return true;
    if (loop && isInside(node, loop)) return true;
  }
  return false;
}

function isInside(node: AstNode, container: AstNode): boolean {
  for (let n: AstNode | undefined = node; n; n = n.$container) if (n === container) return true;
  return false;
}

/** A use of the parameter: `selector`, or `$operationdata.selector`. */
function refersTo(node: AstNode, name: string): boolean {
  if (isParameterReference(node)) return node.parameter?.$refText === name;
  return (
    isPropertyChainReference(node) && node.scope === 'operationdata' && node.properties[0] === name
  );
}
