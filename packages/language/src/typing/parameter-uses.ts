/**
 * What the parameters of an action are used for (spec 070): every place where the action, or an
 * action that it calls, gives one of them to an operation, a controller or a `for`. A call of the
 * action is checked against these, and the kind of text of a parameter (a selector, a class name,
 * a translation key, a route) comes from them too:
 * `spotlight("#tok-timelin")` → Unknown CSS ID … Did you mean: tok-timeline?
 */
import { type AstNode, AstUtils } from 'langium';
import {
  type ActionDefinition,
  type EventActionDefinition,
  type Expression,
  isActionDefinition,
  isArrayLiteral,
  isBinaryExpression,
  isEventActionDefinition,
  isForStatement,
  isObjectLiteral,
  isObjectProperty,
  isOperationCall,
  isParameterReference,
  isPropertyChainReference,
  isStaggerBlock,
  isSystemPropertyReference,
  isUnaryExpression,
  isWithStatement,
  type OperationCall,
  type Parameter,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { changedNames, conditionsAround, fillingOf } from './branch-conditions.js';
import { calculatedWith, divisorOf } from './check-operators.js';
import { ALWAYS, all, type Condition, fillIn, sameName, UNKNOWN } from './conditions.js';
import { broadcastType } from './events.js';
import { itemsOf, readOf, writtenNames } from './expression-types.js';
import { parameterTypes, receiverOf } from './signature-types.js';
import {
  ANY,
  base,
  fieldOf,
  itemType,
  LIST,
  listOf,
  members,
  type TextKind,
  type Type,
} from './types.js';

/** The receiver of a value that is calculated with; the input is the operator */
export const OPERATOR = 'operator';

export interface ParameterUse {
  readonly type: Type;
  /** The operation, the controller, `for`, or `OPERATOR` */
  readonly receiver: string;
  /** The parameter of the receiver */
  readonly input: string;
  /**
   * When the value of a call comes here: the `if`s around it, as a condition on the parameters of
   * the action. Unknown after the action wrote another value in its place.
   */
  readonly when: Condition;
  /** How many fields and items deep in the value of the parameter: 0 is the value itself */
  readonly depth: number;
  /** The receiver does without it too */
  readonly optional?: boolean;
  /** It is an item of the list that `input` is */
  readonly isItem?: true;
}

/** What has parameters that it uses: an action, also one that an event starts */
export type Receiving = ActionDefinition | EventActionDefinition;

type Uses = ReadonlyMap<string, readonly ParameterUse[]>;

/** The action `call` calls, when it is an action call (not an operation). */
export function calledAction(call: OperationCall): ActionDefinition | undefined {
  const target = call.operationName?.ref;
  return isActionDefinition(target) ? target : undefined;
}

/** `stagger … with reveal()`: the first parameter gets the current item, without an argument */
export const implicitArguments = (call: OperationCall): number =>
  isStaggerBlock(call.$container) && call.$containerProperty === 'actionCall' ? 1 : 0;

/** What the argument at `index` of `call` is used for */
export function argumentUses(
  call: OperationCall,
  index: number,
  visiting?: ReadonlySet<Receiving>
): readonly ParameterUse[] {
  const action = calledAction(call);
  if (action) {
    const parameter = action.parameters[index + implicitArguments(call)];
    const uses = (parameter && usesOf(action, visiting).get(parameter.name)) ?? [];
    return uses.map(use => ({ ...use, when: whenCalled(use.when, action, call) }));
  }
  const receiver = receiverOf(call);
  const input = receiver?.signature.parameters[index - receiver.from];
  if (!receiver || !input) return [];
  const type =
    (index === 0 && broadcastType(call)) ||
    parameterTypes(receiver.signature)[index - receiver.from];
  return [
    {
      type,
      receiver: receiver.signature.systemName,
      input: input.name,
      when: ALWAYS,
      depth: 0,
      optional: !input.required,
    },
  ];
}

/** A list of which each item is known, as the arguments of an event, or any other list */
const itemAt = (list: Type, index: number): Type =>
  list.kind === 'list' && list.items ? (list.items[index] ?? ANY) : itemType(list);

/**
 * What is asked for where `expression` stands: as an argument, or as a field or an item in one
 * (`500ms` in `tween({ duration: 500ms })`). Empty when nothing says it.
 */
export function askedAt(
  expression: Expression,
  visiting?: ReadonlySet<Receiving>
): readonly ParameterUse[] {
  const { $container: container } = expression;
  if (isOperationCall(container)) {
    return argumentUses(container, expression.$containerIndex ?? 0, visiting);
  }
  if (isStaggerBlock(container) && container.actionCall) {
    const uses = argumentUses(container.actionCall, -1, visiting);
    return uses.map(use => ({ ...use, type: listOf(use.type) }));
  }
  if (isArrayLiteral(container)) {
    return askedAt(container, visiting).map(use => ({
      ...use,
      type: itemAt(use.type, expression.$containerIndex ?? 0),
      isItem: true,
    }));
  }
  if (!isObjectProperty(container)) return [];
  return askedAt(container.$container, visiting).map(use => {
    const field = fieldOf(use.type, container.key);
    return {
      ...use,
      input: `${use.input}.${container.key}`,
      type: field.found ? field.type : ANY,
    };
  });
}

/**
 * `when`, which is about the parameters of `action`, for the values that `call` gives them. `item`:
 * what a `stagger` gives the first one.
 */
export const whenCalled = (
  when: Condition,
  action: Receiving,
  call: OperationCall,
  item?: Expression
): Condition =>
  fillIn(when, name => {
    const [parameter, ...fields] = name.split('.');
    const index = action.parameters.findIndex(each => each.name === parameter);
    if (index === -1) return sameName(name);
    return fillingOf(givenTo(action, index, call, item), fields);
  });

/** What `call` gives the parameter at `index`: an argument, or an item of `broadcastEvent([…])` */
function givenTo(
  action: Receiving,
  index: number,
  call: OperationCall,
  item: Expression | undefined
): Expression | undefined {
  const [first] = call.args;
  if (isEventActionDefinition(action)) return first && itemsOf(first)[index]?.value;
  // `requestAction("show") startAction({ card: 1 })`
  if (isObjectLiteral(first) && !calledAction(call)) {
    return first.properties.find(({ key }) => key === action.parameters[index].name)?.value;
  }
  const implicit = implicitArguments(call);
  return index < implicit ? item : call.args[index - implicit];
}

/** What `expression` reads of a parameter: the names after it, `null` for an item of a list */
function partOf(
  expression: Expression
): { readonly parameter: Parameter; readonly path: readonly (string | null)[] } | undefined {
  if (isParameterReference(expression)) {
    const parameter = expression.parameter?.ref;
    return parameter && { parameter, path: [] };
  }
  const read = readOf(expression);
  if (!read) return undefined;
  if (read.parameter) return { parameter: read.parameter, path: read.fields };
  const list = partOf(read.collection);
  return list && { ...list, path: [...list.path, null, ...read.fields] };
}

/** What a value is that has `type` at `path`. `optional`: the last field does not have to be there. */
const around = (type: Type, path: readonly (string | null)[], optional = false): Type =>
  path.reduceRight((inner: Type, step, index): Type => {
    if (step === null) return listOf(inner);
    const isOptional = optional && index === path.length - 1;
    const field = { type: inner, ...(isOptional && { optional }) };
    return { kind: 'object', open: true, fields: { [step]: field } };
  }, type);

/** The fields that are read inside `{ width: @@bar.size }` and `"Lap " + @@lap.number` */
const fieldReadsIn = (argument: Expression): readonly Expression[] =>
  AstUtils.streamAllContents(argument)
    .filter(
      (node): node is Expression =>
        isPropertyChainReference(node) || isSystemPropertyReference(node)
    )
    .filter(node => (partOf(node)?.path.length ?? 0) > 0)
    .toArray();

/** It is the field or the item, and no part of a calculation */
const isWhole = (node: AstNode): boolean =>
  isObjectProperty(node.$container) || isArrayLiteral(node.$container);

/** The parameters that are a field or an item in the argument: `{ duration: ms }` */
const partsOf = (argument: Expression): readonly Expression[] =>
  AstUtils.streamAllContents(argument).filter(isParameterReference).filter(isWhole).toArray();

/** The value itself can be anything there, but the field has to exist */
const readIn = (call: OperationCall, index: number): readonly ParameterUse[] => [
  {
    type: ANY,
    receiver: getOperationCallName(call),
    input:
      receiverOf(call)?.signature.parameters[index]?.name ??
      calledAction(call)?.parameters[index]?.name ??
      '',
    when: ALWAYS,
    depth: 0,
  },
];

interface Known {
  readonly uses: Uses;
  /** The calls in the action, with the action that each called */
  readonly calls: readonly (readonly [OperationCall, ActionDefinition | undefined])[];
}

const known = new WeakMap<Receiving, Known>();

/**
 * Whether what is known of `action` is still true: an action of a library can change without the
 * AST of the actions that call it changing.
 */
function isCurrent(action: Receiving, seen: Set<Receiving> = new Set()): boolean {
  if (seen.has(action)) return true;
  seen.add(action);
  return (
    known
      .get(action)
      ?.calls.every(
        ([call, callee]) =>
          calledAction(call) === callee && (callee === undefined || isCurrent(callee, seen))
      ) ?? false
  );
}

/** What each parameter of `action` is used for, by its name. */
export function usesOf(action: Receiving, visiting: ReadonlySet<Receiving> = new Set()): Uses {
  if (visiting.has(action)) return new Map(); // recursion: nothing through the cycle
  const before = known.get(action);
  if (before && isCurrent(action)) return before.uses;

  const inside = new Set([...visiting, action]);
  const uses = new Map<string, ParameterUse[]>();
  const calls: [OperationCall, ActionDefinition | undefined][] = [];
  const written = new Set<string>();
  const changed = changedNames(action);
  const note = (node: AstNode, value: Expression | undefined, of: readonly ParameterUse[]) => {
    const part = of.length > 0 && value ? partOf(value) : undefined;
    if (!part || !action.parameters.includes(part.parameter)) return;
    const { parameter, path } = part;
    const reached = written.has(parameter.name)
      ? UNKNOWN
      : fillIn(conditionsAround(node), name =>
          changed.has(name.split('.')[0]) ? undefined : sameName(name)
        );
    uses.set(parameter.name, [
      ...(uses.get(parameter.name) ?? []),
      ...of.map(use => ({
        ...use,
        type: around(use.type, path, use.optional),
        depth: use.depth + path.length,
        when: all(reached, use.when),
      })),
    ]);
  };

  for (const node of AstUtils.streamAllContents(action)) {
    if (isWithStatement(node)) {
      const type = base('string', 'selector');
      note(node, node.selector, [
        { type, receiver: 'selectElement', input: 'selector', when: ALWAYS, depth: 0 },
      ]);
    } else if (isForStatement(node)) {
      note(node, node.collection, [
        { type: LIST, receiver: 'for', input: 'collection', when: ALWAYS, depth: 0 },
      ]);
    } else if (isBinaryExpression(node) || isUnaryExpression(node)) {
      const type = base('number');
      for (const operand of calculatedWith(node)) {
        note(node, operand, [{ type, receiver: OPERATOR, input: node.op, when: ALWAYS, depth: 0 }]);
      }
      note(node, divisorOf(node), [
        { type: ANY, receiver: OPERATOR, input: 'divisor', when: ALWAYS, depth: 0 },
      ]);
    } else if (isOperationCall(node)) {
      calls.push([node, calledAction(node)]);
      // `optional` is about the whole argument
      const whole = (part: Expression) =>
        askedAt(part, inside).map(use => ({ ...use, optional: false }));
      node.args.forEach((argument, index) => {
        if (partOf(argument)) {
          note(node, argument, argumentUses(node, index, inside));
        } else {
          for (const read of fieldReadsIn(argument)) {
            note(node, read, readIn(node, index));
            if (isWhole(read)) note(node, read, whole(read));
          }
          for (const part of partsOf(argument)) {
            note(node, part, whole(part));
          }
        }
      });
      for (const name of writtenNames(node)) written.add(name);
    }
  }
  // Inside a cycle this is only a part of it
  if (visiting.size === 0) known.set(action, { uses, calls });
  return uses;
}

const textKindOf = (uses: readonly ParameterUse[]): TextKind | undefined => {
  const kinds = new Set(
    uses.flatMap(({ type }) =>
      members(type).flatMap(each => (each.kind === 'base' && each.text ? [each.text] : []))
    )
  );
  return kinds.size === 1 ? [...kinds][0] : undefined;
};

/** What the text at `index` of `call` stands for; undefined when it has no kind, or several. */
export const argumentTextKind = (call: OperationCall, index: number): TextKind | undefined =>
  textKindOf(argumentUses(call, index));

/** What the texts stand for that are given to the parameters of `action`, by name. */
export const textKinds = (action: ActionDefinition): ReadonlyMap<string, TextKind> =>
  new Map(
    [...usesOf(action)].flatMap(([name, uses]) => {
      const kind = textKindOf(uses);
      return kind ? [[name, kind] as const] : [];
    })
  );

/** The uses of `parameter`, from the action that it belongs to */
export const usesOfParameter = (parameter: Parameter): readonly ParameterUse[] =>
  isActionDefinition(parameter.$container) || isEventActionDefinition(parameter.$container)
    ? (usesOf(parameter.$container).get(parameter.name) ?? [])
    : [];
