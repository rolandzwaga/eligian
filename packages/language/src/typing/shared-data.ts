/**
 * What is set in one place and read in another (spec 072): `$globaldata`, and the variables of an
 * action. There is no declaration, so its type comes from what sets it, in the program and in the
 * library actions that it reaches.
 */
import { type AstNode, AstUtils } from 'langium';
import { constantsReferencedBy, evaluateExpression } from '../compiler/expression-evaluator.js';
import {
  type ActionDefinition,
  type Expression,
  isActionDefinition,
  isArrayLiteral,
  isObjectLiteral,
  isOperationCall,
  isStringLiteral,
  isVariableDeclaration,
  isVariableReference,
  type OperationCall,
  type Program,
  type VariableDeclaration,
} from '../generated/ast.js';
import { hostMentions } from '../utils/host-texts.js';
import { mentionOf } from '../utils/mentions.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { ANY, members, type Type, union } from './types.js';

export type Store = 'globaldata' | 'variables';

/** One place that sets a name */
export interface Setter {
  /** The call, or the constant */
  readonly node: AstNode;
  /** Undefined when only what an earlier operation left says what it is */
  readonly value?: Expression;
  /** It sets a field of the value that is there */
  readonly isPart: boolean;
}

interface SharedData {
  readonly program: Program;
  readonly setters: Readonly<Record<Store, ReadonlyMap<string, readonly Setter[]>>>;
  /** A call sets names that are only known while it plays */
  readonly isOpen: Readonly<Record<Store, boolean>>;
}

const known = new WeakMap<AstNode, SharedData>();

/** `expression`, or what the constant has that it refers to */
const writtenValue = (expression: Expression | undefined): Expression | undefined =>
  isVariableReference(expression) ? expression.variable?.ref?.value : expression;

/** The names in a list of texts; undefined when one of them is not known */
export function namesIn(expression: Expression | undefined): readonly string[] | undefined {
  const list = writtenValue(expression);
  if (!isArrayLiteral(list)) return undefined;
  const names = list.elements.map(writtenValue);
  return names.every(isStringLiteral) ? names.map(({ value }) => value) : undefined;
}

/** `$globaldata.cards[0].title` */
const TARGET = /^\$(globaldata|scope\.variables)\.([^.[]+)(.*)$/i;

/** The store, the name and whether more comes after it; undefined for another text */
export function sharedName(
  text: string
): { readonly store: Store; readonly name: string; readonly isPart: boolean } | undefined {
  const [, store, name, rest] = TARGET.exec(text) ?? [];
  if (!store) return undefined;
  return {
    store: store.toLowerCase() === 'globaldata' ? 'globaldata' : 'variables',
    name,
    isPart: rest !== '',
  };
}

/** The compiler puts the value of this constant where it is used */
const isFixed = ({ value }: Partial<VariableDeclaration>): boolean =>
  value === undefined || evaluateExpression(value, constantsReferencedBy(value)).canEvaluate;

type Found = { readonly store: Store; readonly name?: string; readonly setter: Setter };

/** What a call of an operation sets; without a name when that is not known */
function settersOf(node: OperationCall): readonly Found[] {
  const [first, second] = node.args;
  const isPart = false;
  switch (getOperationCallName(node)) {
    case 'setGlobalData':
      return (namesIn(first) ?? [undefined]).map(name => ({
        store: 'globaldata',
        name,
        setter: { node, isPart },
      }));
    case 'setVariable': {
      const name = writtenValue(first);
      return [
        {
          store: 'variables',
          name: isStringLiteral(name) ? name.value : undefined,
          setter: { node, value: second, isPart },
        },
      ];
    }
    case 'setData': {
      const data = writtenValue(first);
      if (!isObjectLiteral(data)) {
        return (['globaldata', 'variables'] as const).map(store => ({
          store,
          setter: { node, isPart },
        }));
      }
      return data.properties.flatMap(({ key, value }) => {
        const target = sharedName(String(key));
        return target ? [{ ...target, setter: { node, value, isPart: target.isPart } }] : [];
      });
    }
    default:
      return [];
  }
}

/** Finds out what `program` sets, with the library actions that it reaches: before anything asks. */
export function readSharedData(program: Program, reached: readonly ActionDefinition[]): void {
  const found = [program, ...new Set(reached)].flatMap(root =>
    AstUtils.streamAst(root)
      .flatMap((node): readonly Found[] => {
        if (isOperationCall(node)) {
          return isActionDefinition(node.operationName?.ref) ? [] : settersOf(node);
        }
        // A constant with a value that is only known while it plays is global data of that name, and
        // in an action a variable. Any other is only there while the program compiles
        if (!isVariableDeclaration(node) || !node.name || isFixed(node)) return [];
        const store = node.$container === program ? 'globaldata' : 'variables';
        return [{ store, name: node.name, setter: { node, value: node.value, isPart: false } }];
      })
      .toArray()
  );
  const ofStore = (store: Store) => {
    const setters = new Map<string, Setter[]>();
    for (const each of found) {
      if (each.store !== store || each.name === undefined) continue;
      setters.set(each.name, [...(setters.get(each.name) ?? []), each.setter]);
    }
    return setters;
  };
  const isOpen = (store: Store) =>
    found.some(each => each.store === store && each.name === undefined);
  known.set(program, {
    program,
    setters: { globaldata: ofStore('globaldata'), variables: ofStore('variables') },
    isOpen: { globaldata: isOpen('globaldata'), variables: isOpen('variables') },
  });
}

const given = new WeakMap<AstNode, Map<string, Type>>();

/** `setGlobalData(["points"])` sets what `$operationdata.points` is there */
export const recordGiven = (call: AstNode, name: string, type: Type): void => {
  const types = given.get(call) ?? new Map<string, Type>();
  given.set(call, types.set(name, type));
};

/**
 * What sets `name`. Undefined when that is not known: in a library, which another program can use
 * too, and when the host module of the program has the name.
 */
export function settersIn(
  program: AstNode,
  store: Store,
  name: string
): readonly Setter[] | undefined {
  const data = known.get(program);
  if (!data || data.isOpen[store]) return undefined;
  if (hostMentions(program, mentionOf(name))) return undefined;
  return data.setters[store].get(name) ?? [];
}

/** The names that have a value, for completion and *Did you mean* */
export const namesSet = (program: AstNode, store: Store): readonly string[] => [
  ...(known.get(program)?.setters[store].keys() ?? []),
];

/** Every object of `type` can have more fields */
const opened = (type: Type): Type =>
  union(members(type).map(each => (each.kind === 'object' ? { ...each, open: true } : each)));

const following = new Set<string>();

/**
 * What `name` is at `node`, by all that sets it; undefined when that is not known, or when nothing
 * does. `of`: the type of an expression.
 */
export function sharedType(
  node: AstNode,
  store: Store,
  name: string,
  of: (expression: Expression) => Type
): Type | undefined {
  const program = AstUtils.findRootNode(node);
  const setters = settersIn(program, store, name);
  if (!setters || setters.length === 0) return undefined;
  const key = `${store}.${name}`;
  // `setData({ "$globaldata.n": $globaldata.n + 1 })` says nothing more
  if (following.has(key)) return undefined;
  following.add(key);
  try {
    const whole = setters.filter(({ isPart }) => !isPart);
    const types = whole.map(setter =>
      setter.value ? of(setter.value) : (given.get(setter.node)?.get(name) ?? ANY)
    );
    const type = types.length > 0 ? union(types) : ANY;
    return whole.length < setters.length ? opened(type) : type;
  } finally {
    following.delete(key);
  }
}
