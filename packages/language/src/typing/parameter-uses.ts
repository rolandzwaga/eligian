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
  type Expression,
  isActionDefinition,
  isForStatement,
  isIfStatement,
  isObjectLiteral,
  isOperationCall,
  isParameterReference,
  isStaggerBlock,
  isWithStatement,
  type OperationCall,
  type Parameter,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { parameterTypes, receiverOf } from './signature-types.js';
import { base, LIST, members, type TextKind, type Type } from './types.js';

export interface ParameterUse {
  readonly type: Type;
  /** The operation, the controller, or `for` */
  readonly receiver: string;
  /** The parameter of the receiver */
  readonly input: string;
  /**
   * Under an `if` that looks at a parameter of an action, or after the action wrote another value
   * in its place: the value of a call may never come here.
   */
  readonly depends: boolean;
}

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
  visiting?: ReadonlySet<ActionDefinition>
): readonly ParameterUse[] {
  const action = calledAction(call);
  if (action) {
    const parameter = action.parameters[index + implicitArguments(call)];
    return (parameter && usesOf(action, visiting).get(parameter.name)) ?? [];
  }
  const receiver = receiverOf(call);
  const input = receiver?.signature.parameters[index - receiver.from];
  if (!receiver || !input) return [];
  const type = parameterTypes(receiver.signature)[index - receiver.from];
  return [{ type, receiver: receiver.signature.systemName, input: input.name, depends: false }];
}

/** Whether `node` only runs when a condition on a parameter holds */
function underCondition(node: AstNode, action: ActionDefinition): boolean {
  for (let at: AstNode = node; at !== action && at.$container; at = at.$container) {
    const container = at.$container;
    if (
      isIfStatement(container) &&
      at.$containerProperty !== 'condition' &&
      AstUtils.streamAst(container.condition).some(isParameterReference)
    ) {
      return true;
    }
  }
  return false;
}

/** The names that `setOperationData({ … })` and `setData({ "$operationdata.…": … })` write */
function writtenNames(call: OperationCall): readonly string[] {
  const name = getOperationCallName(call);
  const [data] = call.args;
  if ((name !== 'setOperationData' && name !== 'setData') || !isObjectLiteral(data)) return [];
  return data.properties.map(({ key }) => String(key).replace(/^\$operationdata\./, ''));
}

interface Known {
  readonly uses: Uses;
  /** The calls in the action, with the action that each called */
  readonly calls: readonly (readonly [OperationCall, ActionDefinition | undefined])[];
}

const known = new WeakMap<ActionDefinition, Known>();

/**
 * Whether what is known of `action` is still true: an action of a library can change without the
 * AST of the actions that call it changing.
 */
function isCurrent(action: ActionDefinition, seen: Set<ActionDefinition> = new Set()): boolean {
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
export function usesOf(
  action: ActionDefinition,
  visiting: ReadonlySet<ActionDefinition> = new Set()
): Uses {
  if (visiting.has(action)) return new Map(); // recursion: nothing through the cycle
  const before = known.get(action);
  if (before && isCurrent(action)) return before.uses;

  const inside = new Set([...visiting, action]);
  const uses = new Map<string, ParameterUse[]>();
  const calls: [OperationCall, ActionDefinition | undefined][] = [];
  const written = new Set<string>();
  const note = (node: AstNode, value: Expression | undefined, of: readonly ParameterUse[]) => {
    if (of.length === 0 || !isParameterReference(value)) return;
    const parameter = value.parameter?.ref;
    if (!parameter || !action.parameters.includes(parameter)) return;
    const depends = written.has(parameter.name) || underCondition(node, action);
    uses.set(parameter.name, [
      ...(uses.get(parameter.name) ?? []),
      ...of.map(use => (depends ? { ...use, depends } : use)),
    ]);
  };

  for (const node of AstUtils.streamAllContents(action)) {
    if (isWithStatement(node)) {
      const type = base('string', 'selector');
      note(node, node.selector, [
        { type, receiver: 'selectElement', input: 'selector', depends: false },
      ]);
    } else if (isForStatement(node)) {
      note(node, node.collection, [
        { type: LIST, receiver: 'for', input: 'collection', depends: false },
      ]);
    } else if (isOperationCall(node)) {
      calls.push([node, calledAction(node)]);
      node.args.forEach((argument, index) => {
        if (isParameterReference(argument)) {
          note(node, argument, argumentUses(node, index, inside));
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
  isActionDefinition(parameter.$container)
    ? (usesOf(parameter.$container).get(parameter.name) ?? [])
    : [];
