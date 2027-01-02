/**
 * Conditions that are always the same, and comparisons of values that are never equal (spec 072,
 * phase 7). `==` of Eligius is `===`: `"5" == 5` is false. `<` and `>` do convert, so there only
 * what can never be a number counts.
 */
import { type AstNode, AstUtils } from 'langium';
import {
  type BinaryExpression,
  type Expression,
  type ForStatement,
  type IfStatement,
  isActionDefinition,
  isBinaryExpression,
  isEventActionDefinition,
  isForStatement,
  isIfStatement,
  isOperationCall,
  isParameterReference,
  isPropertyChainReference,
  isSystemPropertyReference,
  isUnaryExpression,
  isVariableReference,
  type OperationCall,
  type Parameter,
  type StaggerBlock,
} from '../generated/ast.js';
import { findSimilar } from '../utils/similar-names.js';
import { changedNames, conditionOf } from './branch-conditions.js';
import { type Condition, canHold, fillIn, not, sameName } from './conditions.js';
import { declaredType, typeOf } from './expression-types.js';
import { calledAction, implicitArguments, type Receiving } from './parameter-uses.js';
import { fixedValues, jsonType, members, type Type } from './types.js';

// --- Values of different types ----------------------------------------------------

const EQUALITY: ReadonlySet<string> = new Set(['==', '!=']);
const ORDER: ReadonlySet<string> = new Set(['<', '>', '<=', '>=']);

const WORDS: Readonly<Record<string, string>> = {
  string: 'a text',
  number: 'a number',
  boolean: 'true or false',
  object: 'an object',
  array: 'a list',
};

export interface ConditionProblem {
  readonly message: string;
  readonly suggestions?: readonly string[];
  /** The side of the comparison that is wrong, when it is one of them */
  readonly node?: Expression;
}

/** What JSON calls each thing that the value can be; undefined when that is not known */
function kindsOf(type: Type): ReadonlySet<string> | undefined {
  if (type.kind === 'any' && type.texts) return new Set(['string']);
  const kinds = members(type).map(jsonType);
  return kinds.includes(undefined) ? undefined : new Set(kinds as string[]);
}

const wordsOf = (kinds: ReadonlySet<string>): string =>
  [...kinds].map(kind => WORDS[kind] ?? kind).join(' or ');

const textOf = (node: AstNode): string => node.$cstNode?.text ?? '';

/** Why `expression` compares two things that are never equal, or that have no order */
export function comparisonProblem(expression: BinaryExpression): ConditionProblem | undefined {
  const { op, left, right } = expression;
  if (!left || !right) return undefined;
  const sides = [typeOf(left), typeOf(right)];
  const [a, b] = sides.map(kindsOf);
  if (!a || !b) return undefined;
  if (EQUALITY.has(op)) {
    const isSame = [...a].some(kind => b.has(kind));
    if (isSame) return valueProblem(expression, sides);
    const result = op === '==' ? 'never true' : 'always true';
    const hint =
      isUnaryExpression(left) && left.op === '!'
        ? `. The '!' comes first: write ${textOf(left.operand)} ${op === '==' ? '!=' : '=='} ${textOf(right)}`
        : hintFor(left, right, a, b);
    return {
      message: `'${textOf(expression)}' is ${result}: it compares ${wordsOf(a)} with ${wordsOf(b)}${hint}`,
    };
  }
  if (!ORDER.has(op)) return undefined;
  // A text that is read while playing, as that of a form field, can have a number in it
  const isOpen = sides.some(type => type.kind === 'any');
  const isOrdered = [...a].some(kind => b.has(kind) && (kind === 'number' || kind === 'string'));
  return isOpen || isOrdered
    ? undefined
    : {
        message: `'${textOf(expression)}' compares ${wordsOf(a)} with ${wordsOf(b)}: only two numbers have an order`,
      };
}

/** `age == 5` where the text `"5"` is meant */
function hintFor(
  left: Expression,
  right: Expression,
  a: ReadonlySet<string>,
  b: ReadonlySet<string>
): string {
  const literal = [
    [right, a],
    [left, b],
  ] as const;
  for (const [side, other] of literal) {
    const type = typeOf(side);
    if (type.kind !== 'literal' || isVariableReference(side)) continue;
    if (other.has('string') && typeof type.value !== 'string') return `. Write "${type.value}"`;
    if (typeof type.value !== 'string') continue;
    const isNumber = type.value.trim() !== '' && !Number.isNaN(Number(type.value));
    if (other.has('number') && isNumber) return `. Write ${Number(type.value)}`;
    if (other.has('boolean') && /^(?:true|false)$/.test(type.value)) return `. Write ${type.value}`;
  }
  return '';
}

type Values = readonly (string | number | boolean)[];

/** All that a value can be; undefined when that is not known */
const valuesOf = (type: Type): Values | undefined =>
  type.kind === 'any' ? (Array.isArray(type.texts) ? type.texts : undefined) : fixedValues(type);

/** A value that the other side never has: an option that is not in the `<select>` */
function valueProblem(
  { op, left, right }: BinaryExpression,
  sides: readonly Type[]
): ConditionProblem | undefined {
  // Two values that are written: that condition is always the same
  const isWritten = [left, right].every(
    (side, index) => sides[index].kind === 'literal' && !isRead(side)
  );
  const [a, b] = sides.map(valuesOf);
  if (isWritten || !a || !b || a.some(value => b.includes(value))) return undefined;
  const [wanted, known] = isRead(left) ? [b, a] : [a, b];
  const shown = (values: Values) => values.map(value => JSON.stringify(value)).join(', ');
  const [only] = wanted;
  const suggestions =
    wanted.length === 1 && typeof only === 'string' ? findSimilar(only, known.map(String)) : [];
  const hint = suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : '';
  return {
    message: `This is ${op === '==' ? 'never' : 'always'} true: the value is only ever ${shown(known)}, not ${shown(wanted)}${hint}`,
    suggestions,
    ...(wanted.length === 1 && { node: isRead(left) ? right : left }),
  };
}

/** It can be another value each time */
const isRead = (expression: Expression): boolean =>
  AstUtils.streamAst(expression).some(
    node =>
      isParameterReference(node) ||
      isSystemPropertyReference(node) ||
      isPropertyChainReference(node)
  );

// --- Conditions that are always the same -------------------------------------------

interface Fact {
  readonly condition: Condition;
  /** False for an `else`: of a value that is no number, `n > 5` and `n <= 5` are both false */
  readonly isThen: boolean;
}

/** What is sure at `node`, from the `if`s around it. An operation in between can change a value */
function factsAround(node: AstNode): readonly Fact[] {
  const owner = AstUtils.getContainerOfType(
    node,
    (each): each is Receiving => isActionDefinition(each) || isEventActionDefinition(each)
  );
  const parameters = new Set(owner?.parameters.map(({ name }) => name));
  const changed = owner ? changedNames(owner) : new Set<string>();
  const facts: Fact[] = [];
  let isDirect = true;
  for (let at: AstNode = node; at.$container; at = at.$container) {
    const container = at.$container;
    if ((at.$containerIndex ?? 0) > 0 || isForStatement(container)) isDirect = false;
    if (!isIfStatement(container) || at.$containerProperty === 'condition') continue;
    const isSure = isDirect;
    const condition = fillIn(conditionOf(container.condition), name => {
      const [first] = name.split('.');
      return isSure || (parameters.has(first) && !changed.has(first)) ? sameName(name) : undefined;
    });
    const isThen = at.$containerProperty === 'thenOps';
    facts.push({ condition: isThen ? condition : not(condition), isThen });
  }
  return facts;
}

/** `if (@showNotes)`: a constant that is a switch for the author */
const isSwitch = (condition: Expression): boolean =>
  isUnaryExpression(condition)
    ? isSwitch(condition.operand)
    : isVariableReference(condition) ||
      (isBinaryExpression(condition) &&
        (condition.op === '&&' || condition.op === '||') &&
        (isSwitch(condition.left) || isSwitch(condition.right)));

const hasComparisonProblem = (condition: Expression): boolean =>
  AstUtils.streamAst(condition)
    .filter(isBinaryExpression)
    .some(each => comparisonProblem(each) !== undefined);

/** Why the condition of an `if` is always the same */
export function fixedCondition({ condition, elseOps }: IfStatement): string | undefined {
  if (!condition || isSwitch(condition) || hasComparisonProblem(condition)) return undefined;
  const facts = factsAround(condition.$container);
  const all = facts.map(each => each.condition);
  if (canHold(...all) === 'impossible') return undefined; // the `if` around it has it
  const own = conditionOf(condition);
  const why = (isAlone: boolean) => (isAlone ? '' : ", because of the 'if' around or before it");
  if (canHold(...all, own) === 'impossible') {
    return `This condition is never true${why(canHold(own) === 'impossible')}: what is in the block never runs`;
  }
  const sure = facts.filter(({ isThen }) => isThen).map(each => each.condition);
  if (canHold(...sure, not(own)) !== 'impossible') return undefined;
  const then = elseOps.length > 0 ? 'what is in the else never runs' : "the 'if' is not needed";
  return `This condition is always true${why(canHold(not(own)) === 'impossible')}: ${then}`;
}

// --- Lists and loops ---------------------------------------------------------------

/** Whether the list is written in the program, and has nothing in it */
export function isEmptyList(node: ForStatement | StaggerBlock): boolean {
  const list = node.$type === 'ForStatement' ? node.collection : node.items;
  if (!list || isRead(list)) return false;
  const type = typeOf(list);
  return type.kind === 'list' && type.items?.length === 0;
}

// --- What a parameter is compared with ----------------------------------------------

/** The texts that `parameter` is compared with, also in the actions that it is passed on to */
function comparedWith(
  parameter: Parameter,
  seen: ReadonlySet<Parameter> = new Set()
): ReadonlySet<string> {
  if (seen.has(parameter)) return new Set();
  const inside = new Set([...seen, parameter]);
  const isIt = (expression: Expression | undefined): boolean =>
    isParameterReference(expression) && expression.parameter?.ref === parameter;
  return new Set(
    AstUtils.streamAllContents(parameter.$container)
      .flatMap((node): readonly string[] => {
        if (isBinaryExpression(node) && EQUALITY.has(node.op)) {
          const other = isIt(node.left) ? node.right : isIt(node.right) ? node.left : undefined;
          const type = typeOf(other);
          return type.kind === 'literal' && typeof type.value === 'string' ? [type.value] : [];
        }
        if (!isOperationCall(node)) return [];
        const action = calledAction(node);
        return node.args.flatMap((argument, index) => {
          const next = action?.parameters[index + implicitArguments(node)];
          return next && isIt(argument) ? [...comparedWith(next, inside)] : [];
        });
      })
      .toArray()
  );
}

/** `act("bgi")` where the action only compares it with `"big"` and `"small"` */
export function neverCompared(
  call: OperationCall
): readonly (ConditionProblem & { readonly index: number })[] {
  const action = calledAction(call);
  if (!action) return [];
  return call.args.flatMap((argument, index) => {
    const parameter = action.parameters[index + implicitArguments(call)];
    const given = typeOf(argument);
    if (!parameter || given.kind !== 'literal' || typeof given.value !== 'string') return [];
    if (fixedValues(declaredType(parameter))) return []; // its type has it
    const texts = comparedWith(parameter);
    if (texts.has(given.value)) return [];
    const suggestions = findSimilar(given.value, texts);
    if (suggestions.length === 0) return [];
    return [
      {
        index,
        suggestions,
        message: `'${action.name}' compares '${parameter.name}' with ${[...texts].map(text => `"${text}"`).join(', ')}, never with "${given.value}". Did you mean: ${suggestions.join(', ')}?`,
      },
    ];
  });
}
