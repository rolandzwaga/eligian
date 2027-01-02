/**
 * Lowering of runtime values in operation data to Eligius operations.
 *
 * Eligius resolves property chains (`$operationdata.x`, `$globaldata.x`,
 * `$scope.x`) only inside the few operations that resolve their own inputs
 * (selectElement, calc, setOperationData, ...). Every other operation receives
 * the chain as a literal string: `setElementContent(label)` inside an action
 * would insert the text `$operationdata.label`. Two lowerings fix this:
 *
 * 1. Materialization. An operation property whose value contains a property
 *    chain, on an operation that does not resolve that property itself, is
 *    moved into a preceding `setOperationData`, which resolves chains
 *    (recursively, inside objects and arrays) and merges the result into the
 *    operation data the next operation reads:
 *
 *        setOperationData({ properties: { template: "$operationdata.label" } })
 *        setElementContent()
 *
 * 2. Runtime string concatenation. The expression transformer replaces each
 *    `"#" + id` with a placeholder and records its parts here. Before the
 *    operation that uses it, the parts are resolved and joined:
 *
 *        setOperationData({ properties: { strings: ["#", "$operationdata.id"] } })
 *        concatenateStrings()                   // → $operationdata.result
 *        selectElement({ selector: "$operationdata.result" })
 *
 *    With more than one concatenation in an operation, each result is copied to
 *    a private key (`__eligianConcat0`, ...) that is removed afterwards. When the
 *    surrounding code uses `$operationdata.result` itself, its value is saved and
 *    restored around the concatenations.
 *
 * 3. Other expressions (`points + 1`, `!visible`, `a > b`). Each becomes a placeholder too, and
 *    its text is given to `evaluate` before the operation:
 *
 *        evaluate({ expressions: { value: "$globaldata.points + 1" } })
 *        setVariable({ name: "next" })
 *
 *    An operation that resolves its own inputs, or has the expression inside an object or list,
 *    reads it from a private key (`__eligianValue0`, ...) that is removed afterwards.
 */

import { Effect } from 'effect';
import { isPropertyChain, RESOLVING_FIELDS } from 'eligius/metadata';
import { type AstNode, AstUtils } from 'langium';
import {
  isActionDefinition,
  isOperationCall,
  isParameterReference,
  isPropertyChainReference,
  isTimeline,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import type { JsonValue, OperationConfigIR } from '../types/eligius-ir.js';
import type { OperationOrigin } from '../types/operation-origin.js';
import type { ScopeContext } from './scope.js';

/** One runtime concatenation found while transforming a statement. */
export interface RuntimeConcat {
  /** Operands in order: constant strings and property-chain strings. */
  readonly parts: readonly JsonValue[];
}

/**
 * Collects the runtime concatenations of one statement. The expression
 * transformer only lowers a concatenation when a collector is in scope; the
 * statement transformer that created it lowers the collected entries.
 */
export interface RuntimeConcatCollector {
  readonly concats: RuntimeConcat[];
  /** The texts of the other expressions */
  readonly expressions: string[];
}

export const createRuntimeConcatCollector = (): RuntimeConcatCollector => ({
  concats: [],
  expressions: [],
});

/**
 * Placeholders are not property chains (so materialization ignores them until
 * they are replaced) and cannot be written in Eligian source (NUL characters).
 */
const PLACEHOLDER = '\u0000eligian';

type PlaceholderKind = 'concat' | 'value';

const placeholder = (kind: PlaceholderKind, index: number): string =>
  `${PLACEHOLDER}:${kind}:${index}`;

function placeholderIndex(value: unknown, kind: PlaceholderKind): number | undefined {
  const start = `${PLACEHOLDER}:${kind}:`;
  return typeof value === 'string' && value.startsWith(start)
    ? Number(value.slice(start.length))
    : undefined;
}

/** Record a concatenation and return the placeholder that stands for its result. */
export function registerRuntimeConcat(
  collector: RuntimeConcatCollector,
  parts: readonly JsonValue[]
): string {
  const index = collector.concats.push({ parts }) - 1;
  return placeholder('concat', index);
}

/** The same for another expression, by its text. */
export const registerRuntimeExpression = (
  collector: RuntimeConcatCollector,
  text: string
): string => placeholder('value', collector.expressions.push(text) - 1);

/** Private operation-data key a concatenation result is copied to. */
export const concatTempKey = (index: number): string => `__eligianConcat${index}`;

/** Private operation-data key the value of an expression is put in. */
export const valueTempKey = (index: number): string => `__eligianValue${index}`;

/** Private operation-data key `$operationdata.result` is saved to. */
export const SAVED_RESULT_KEY = '__eligianSavedResult';

/**
 * Properties that operations resolve themselves, so their chains must be left
 * in place. `'*'` means the operation's data must never be rewritten: its
 * strings are expressions or targets, not values (`when`, `setData` keys), or it
 * is the resolving operation itself (`setOperationData`).
 *
 * The fields are those of Eligius itself.
 */
export const SELF_RESOLVED: Readonly<Record<string, ReadonlySet<string> | '*'>> = {
  ...Object.fromEntries(
    Object.entries(RESOLVING_FIELDS).map(([operation, fields]) => [operation, new Set(fields)])
  ),
  setData: '*',
  setOperationData: '*',
  when: '*',
  evaluate: '*',
  otherwise: '*',
};

function resolvesItself(systemName: string, property: string, value: JsonValue): boolean {
  // Only one chain: the items of an array stay as they are
  if (systemName === 'forEach') return property === 'collection' && typeof value === 'string';
  const resolved = SELF_RESOLVED[systemName];
  return resolved === '*' || (resolved?.has(property) ?? false);
}

/** True when `value` is, or contains (in objects and arrays), a property-chain string. */
export function containsPropertyChain(value: JsonValue | undefined): boolean {
  if (typeof value === 'string') return isPropertyChain(value);
  if (Array.isArray(value)) return value.some(containsPropertyChain);
  if (value !== null && typeof value === 'object') {
    return Object.values(value).some(containsPropertyChain);
  }
  return false;
}

/** The placeholders of this kind in `value`, in the order they were made */
function placeholdersIn(value: JsonValue | undefined, kind: PlaceholderKind): readonly number[] {
  const found = new Set<number>();
  const collect = (part: JsonValue | undefined): void => {
    const index = placeholderIndex(part, kind);
    if (index !== undefined) {
      found.add(index);
    } else if (part !== null && typeof part === 'object') {
      for (const item of Object.values(part)) collect(item);
    }
  };
  collect(value);
  return [...found].sort((a, b) => a - b);
}

function replacePlaceholders(
  value: JsonValue,
  kind: PlaceholderKind,
  replacement: (index: number) => string
): JsonValue {
  const index = placeholderIndex(value, kind);
  if (index !== undefined) return replacement(index);
  if (Array.isArray(value)) return value.map(item => replacePlaceholders(item, kind, replacement));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        replacePlaceholders(item, kind, replacement),
      ])
    );
  }
  return value;
}

/**
 * True when the action (or timeline) around `node` uses `$operationdata.result`
 * itself: it reads the chain, or calls an operation that writes `result`. Its
 * value must then survive the concatenations, which also write `result`.
 */
export function usesOperationDataResult(node: AstNode): boolean {
  const owner =
    AstUtils.getContainerOfType(node, isActionDefinition) ??
    AstUtils.getContainerOfType(node, isTimeline) ??
    AstUtils.findRootNode(node);
  return AstUtils.streamAst(owner).some(
    n =>
      (isPropertyChainReference(n) &&
        n.scope.toLowerCase() === 'operationdata' &&
        n.properties[0] === 'result') ||
      // A parameter with that name lives in the operation data too
      (isParameterReference(n) && n.parameter?.$refText === 'result') ||
      (isOperationCall(n) && RESULT_WRITERS.has(getOperationCallName(n)))
  );
}

/** Eligius operations whose output property is `result`. */
const RESULT_WRITERS = new Set(['concatenateStrings', 'replaceString']);

export interface LowerOptions {
  /** Save and restore `$operationdata.result` around concatenations. */
  readonly preserveResult: boolean;
}

/**
 * Lower the runtime concatenations and unresolved property chains of a
 * statement's operations (see the module comment). Operations without either
 * are returned unchanged, so programs that use neither compile as before.
 */
export function lowerRuntimeValues(
  operations: readonly OperationConfigIR[],
  collector: RuntimeConcatCollector,
  options: LowerOptions
): OperationConfigIR[] {
  return operations.flatMap(op => lowerOperation(op, collector, options));
}

/**
 * An operation that is made for `op`, after the node in the source that `op` comes from.
 */
const helperFor =
  ({ sourceLocation }: OperationConfigIR) =>
  (
    systemName: string,
    operationData: Record<string, JsonValue>,
    origin: OperationOrigin
  ): OperationConfigIR => ({
    id: crypto.randomUUID(),
    systemName,
    operationData,
    sourceLocation,
    origin,
  });

function lowerOperation(
  op: OperationConfigIR,
  collector: RuntimeConcatCollector,
  options: LowerOptions
): OperationConfigIR[] {
  const data = (op.operationData ?? {}) as Record<string, JsonValue>;
  const partsUsed = placeholdersIn(data, 'concat').map(index => collector.concats[index].parts);
  const values = placeholdersIn([data, partsUsed as JsonValue], 'value');
  if (values.length === 0) return lowerConcats(op, collector, options);

  const evaluate = (names: Record<string, JsonValue>) =>
    helperFor(op)('evaluate', { expressions: names }, 'evaluate');

  // Every value that the operation does not read itself is one expression: `evaluate` can put
  // them where the operation looks for them.
  const waiting = Object.entries(data).filter(
    ([key, value]) =>
      !resolvesItself(op.systemName, key, value) &&
      (containsPropertyChain(value) || placeholdersIn([value], 'value').length > 0)
  );
  const isOneExpression = waiting.every(
    ([, value]) => placeholderIndex(value, 'value') !== undefined
  );
  if (partsUsed.length === 0 && isOneExpression && waiting.length === values.length) {
    const names = Object.fromEntries(
      waiting.map(([key, value]) => [
        key,
        collector.expressions[placeholderIndex(value, 'value') ?? 0],
      ])
    );
    const rest = Object.fromEntries(Object.entries(data).filter(([key]) => !(key in names)));
    return [
      evaluate(names),
      { ...op, operationData: Object.keys(rest).length > 0 ? rest : undefined },
    ];
  }

  const chainOf = (index: number) => `$operationdata.${valueTempKey(index)}`;
  const withChains = (value: JsonValue) => replacePlaceholders(value, 'value', chainOf);
  return [
    evaluate(
      Object.fromEntries(values.map(index => [valueTempKey(index), collector.expressions[index]]))
    ),
    ...lowerConcats(
      { ...op, operationData: withChains(data) as Record<string, JsonValue> },
      {
        ...collector,
        concats: collector.concats.map(({ parts }) => ({ parts: parts.map(withChains) })),
      },
      options
    ),
    helperFor(op)(
      'removePropertiesFromOperationData',
      { propertyNames: values.map(valueTempKey) },
      'evaluate'
    ),
  ];
}

function lowerConcats(
  op: OperationConfigIR,
  collector: RuntimeConcatCollector,
  options: LowerOptions
): OperationConfigIR[] {
  const data = (op.operationData ?? {}) as Record<string, JsonValue>;
  const concatIndices = placeholdersIn(data, 'concat');

  // A single concatenation can be read from `$operationdata.result` directly:
  // the operation that resolves it (the materializing setOperationData, or the
  // operation itself) runs right after concatenateStrings. Several need private
  // keys, since each concatenateStrings overwrites `result`.
  const single = concatIndices.length === 1 && !options.preserveResult;
  const resultChain = (index: number) =>
    single ? '$operationdata.result' : `$operationdata.${concatTempKey(index)}`;

  const resolvedData: Record<string, JsonValue> = {};
  for (const [key, value] of Object.entries(data)) {
    resolvedData[key] = replacePlaceholders(value, 'concat', resultChain);
  }

  const materialized: Record<string, JsonValue> = {};
  const remaining: Record<string, JsonValue> = {};
  for (const [key, value] of Object.entries(resolvedData)) {
    if (containsPropertyChain(value) && !resolvesItself(op.systemName, key, value)) {
      materialized[key] = value;
    } else {
      remaining[key] = value;
    }
  }

  if (concatIndices.length === 0 && Object.keys(materialized).length === 0) {
    return [op];
  }

  const helper = helperFor(op);
  const setOperationData = (properties: Record<string, JsonValue>, origin: OperationOrigin) =>
    helper('setOperationData', { properties }, origin);

  const before: OperationConfigIR[] = [];
  const cleanup: string[] = [];

  if (concatIndices.length > 0) {
    if (options.preserveResult) {
      before.push(
        setOperationData({ [SAVED_RESULT_KEY]: '$operationdata.result' }, 'saved-result')
      );
      cleanup.push(SAVED_RESULT_KEY);
    }
    for (const index of concatIndices) {
      const concat = collector.concats[index];
      before.push(setOperationData({ strings: [...concat.parts] }, 'concat'));
      before.push(helper('concatenateStrings', {}, 'concat'));
      if (!single) {
        before.push(
          setOperationData({ [concatTempKey(index)]: '$operationdata.result' }, 'concat')
        );
        cleanup.push(concatTempKey(index));
      }
    }
    if (options.preserveResult) {
      before.push(
        setOperationData({ result: `$operationdata.${SAVED_RESULT_KEY}` }, 'saved-result')
      );
    } else if (!single) {
      // `result` was only ever written by the concatenations
      cleanup.push('result');
    }
  }

  if (Object.keys(materialized).length > 0) {
    before.push(setOperationData(materialized, 'param-binding'));
  }

  const lowered: OperationConfigIR = {
    ...op,
    operationData: Object.keys(remaining).length > 0 ? remaining : undefined,
  };

  const after =
    cleanup.length > 0
      ? [helper('removePropertiesFromOperationData', { propertyNames: cleanup }, 'concat')]
      : [];

  return [...before, lowered, ...after];
}

/**
 * Transform one statement with a fresh concatenation collector in scope, then
 * lower its runtime concatenations and unresolved property chains.
 */
export const withRuntimeValueLowering = <E>(
  node: AstNode,
  scope: ScopeContext,
  build: (scope: ScopeContext) => Effect.Effect<OperationConfigIR[], E>
): Effect.Effect<OperationConfigIR[], E> => {
  const collector = createRuntimeConcatCollector();
  return Effect.map(build({ ...scope, runtimeConcats: collector }), operations =>
    lowerNodeOperations(node, collector, operations)
  );
};

/** {@link lowerRuntimeValues} for the operations of one source node. */
export function lowerNodeOperations(
  node: AstNode,
  collector: RuntimeConcatCollector,
  operations: readonly OperationConfigIR[]
): OperationConfigIR[] {
  return lowerRuntimeValues(operations, collector, {
    preserveResult: collector.concats.length > 0 && usesOperationDataResult(node),
  });
}
