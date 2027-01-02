/** Whether the arguments of a call fit what they are used for (spec 070). */
import { type AstNode, AstUtils } from 'langium';
import type { OperationSignature } from '../compiler/operations/types.js';
import {
  type ActionDefinition,
  type Expression,
  isParameterReference,
  isPropertyChainReference,
  isSystemPropertyReference,
  isVariableReference,
  type OperationCall,
  type Parameter,
} from '../generated/ast.js';
import { findSimilar } from '../utils/similar-names.js';
import { conditionsAround } from './branch-conditions.js';
import { canHold } from './conditions.js';
import { engineFails } from './engine-failures.js';
import { declaredType } from './expression-types.js';
import { type Misfit, misfits, type Place } from './misfits.js';
import {
  implicitArguments,
  OPERATOR,
  type ParameterUse,
  usesOfParameter,
  whenCalled,
} from './parameter-uses.js';
import { parameterTypes } from './signature-types.js';
import { givesTo, isEndless, type TweenProblem, tweenProblems } from './tween-vars.js';
import { fits, fixedValues, jsonType, type NumberMeaning, showType, type Type } from './types.js';

export interface ArgumentProblem {
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly suggestions: readonly string[];
  /** Where in the argument; undefined for the argument itself */
  readonly place?: Place;
}

/** `one of: append, prepend`, or `string | number` */
export function expected(type: Type): string {
  const values = fixedValues(type);
  return values ? `one of: ${values.join(', ')}` : showType(type);
}

/** `0 or more`, `above 0`, `between 0 and 2147483647`, with its unit when that is a time */
function limitsOf({ unit, minimum, above, maximum }: NumberMeaning): string {
  const limits =
    minimum !== undefined && maximum !== undefined
      ? `between ${minimum} and ${maximum}`
      : minimum !== undefined
        ? `of ${minimum} or more`
        : above !== undefined
          ? `above ${above}`
          : `of ${maximum} or less`;
  return `a number ${limits}${unit === 'milliseconds' || unit === 'seconds' ? ` (${unit})` : ''}`;
}

/** The closest number to `value` inside the limits; undefined when there is none: `above 0` */
const nearestIn = (value: number, { minimum, maximum }: NumberMeaning): number | undefined =>
  minimum !== undefined && value < minimum
    ? minimum
    : maximum !== undefined && value > maximum
      ? maximum
      : undefined;

/** The value, when it is known, else its type: in full when it is the kind that `type` asks for */
export function given(value: Type, type: Type): string {
  if (value.kind === 'literal') return JSON.stringify(value.value);
  const json = jsonType(value);
  return `a value of type ${json && json !== jsonType(type) ? json : showType(value)}`;
}

/** The texts of a fixed list that look like `value` */
function similarTo(value: Type, type: Type): readonly string[] {
  const texts = fixedValues(type)?.filter(each => typeof each === 'string');
  return texts && value.kind === 'literal' && typeof value.value === 'string'
    ? findSimilar(value.value, texts)
    : [];
}

const withSuggestions = (message: string, suggestions: readonly string[]) =>
  suggestions.length > 0 ? `${message}. Did you mean: ${suggestions.join(', ')}?` : message;

/** Whether the engine throws or does nothing when `value` comes to this input */
function fails(value: Type, type: Type, receiver: string, input: string): boolean {
  const json = jsonType(value);
  if (!json) return false;
  return engineFails(receiver, input, json === 'string' && fixedValues(type) ? 'unknown' : json);
}

/**
 * The value of the expression can be another one than its type says: a parameter with an annotation
 * gets what its callers give it, and not every item of a list may come to this place.
 */
const isPromised = (expression: AstNode): boolean =>
  AstUtils.streamAst(expression).some(
    node =>
      isParameterReference(node) ||
      isSystemPropertyReference(node) ||
      isPropertyChainReference(node)
  );

/** Outside its limits, where the engine throws or does nothing */
const isRefused = (misfit: Misfit): boolean =>
  misfit.kind === 'limit' && misfit.number.otherwise !== 'another value';

const isLiteral = (expression: Expression): boolean =>
  !isVariableReference(expression) &&
  !isPromised(expression) &&
  expression.$type !== 'BinaryExpression' &&
  expression.$type !== 'UnaryExpression';

/**
 * What to say about a misfit of the parameter `name` of `owner`. `reader`: the operation that asks
 * for it, when the declaration does not.
 */
function problemOf(
  misfit: Misfit,
  severity: ArgumentProblem['severity'],
  name: string,
  owner: string,
  reader?: string
): ArgumentProblem {
  const subject = `Parameter '${name}${misfit.path}' of ${owner}`;
  const problem = (message: string, suggestions: readonly string[]): ArgumentProblem => ({
    severity,
    message: withSuggestions(message, suggestions),
    suggestions,
    ...(misfit.place && { place: misfit.place }),
  });
  switch (misfit.kind) {
    case 'missing': {
      const why = reader ? `, which ${reader} reads` : '';
      return problem(
        `${subject} has no field '${misfit.name}'${misfit.similar ? ` (it has '${misfit.similar}')` : ''}${why}`,
        misfit.written === undefined ? [] : [misfit.name]
      );
    }
    case 'unknown':
      return problem(`${subject} takes no field '${misfit.name}'`, misfit.suggestions);
    case 'limit': {
      const nearest = nearestIn(misfit.value, misfit.number);
      return {
        ...problem(
          reader
            ? `${subject} gets ${misfit.value}, but ${reader} expects ${limitsOf(misfit.number)}`
            : `${subject} expects ${limitsOf(misfit.number)}; got ${misfit.value}`,
          []
        ),
        // Not in the message, which has the limits already
        suggestions: nearest === undefined ? [] : [`${nearest}`],
      };
    }
    case 'value': {
      const value = given(misfit.value, misfit.type);
      const type = expected(misfit.type);
      return problem(
        reader
          ? `${subject} gets ${value}, but ${reader} expects ${type}`
          : `${subject} expects ${type}; got ${value}`,
        similarTo(misfit.value, misfit.type)
      );
    }
  }
}

/** The error of a field that `tween` refuses; `owner`: the action that hands it over */
const refused = (name: string, { path, message, place }: TweenProblem, owner?: string) =>
  ({
    severity: 'error',
    message: owner
      ? `Parameter '${name}${path}' of ${owner} is refused by 'tween': ${message}`
      : `Parameter '${name}${path}' of 'tween' is refused: ${message}`,
    suggestions: [],
    ...(place && { place }),
  }) satisfies ArgumentProblem;

const isSide = (name: string): name is 'from' | 'to' => name === 'from' || name === 'to';

/** What is wrong with the argument for the input at `index` of an operation or a controller. */
export function operationArgumentProblems(
  signature: OperationSignature,
  index: number,
  argument: Expression,
  call?: OperationCall
): readonly ArgumentProblem[] {
  const input = signature.parameters[index];
  if (!input) return [];
  const { systemName } = signature;
  const to = signature.parameters.findIndex(({ name }) => name === 'to');
  const tween =
    systemName === 'tween' && isSide(input.name)
      ? tweenProblems(
          input.name,
          argument,
          call !== undefined && givesTo(call, to),
          call !== undefined && isEndless(call)
        )
      : [];
  const found = misfits(argument, parameterTypes(signature)[index])
    // `tweenProblems` has them
    .filter(({ kind }) => kind !== 'limit' || systemName !== 'tween');
  const inType = found.map(misfit => {
    const certain =
      isRefused(misfit) ||
      (!input.fromModule &&
        misfit.kind === 'value' &&
        misfit.depth === 0 &&
        (isLiteral(argument) ||
          // Eligius' lint has an error for every value that is not in a fixed list
          (!isPromised(argument) &&
            (fixedValues(misfit.type) !== undefined ||
              fails(misfit.value, misfit.type, systemName, input.name)))));
    return problemOf(misfit, certain ? 'error' : 'warning', input.name, `'${systemName}'`);
  });
  return [...tween.map(problem => refused(input.name, problem)), ...inType];
}

/**
 * What is wrong with the value that `parameter` of `action` gets. A wrong type is an error when
 * the engine cannot do anything with it, and, for a parameter with an annotation, in a call that is
 * an event itself (`isEvent`). `place`: where to report an item of a `stagger`, which is no argument.
 */
export function actionArgumentProblems(
  action: ActionDefinition,
  parameter: Parameter,
  argument: Expression,
  call: OperationCall,
  isEvent: boolean,
  place?: Place
): readonly ArgumentProblem[] {
  const owner = `action '${action.name}'`;
  const at = { path: '', depth: 0, ...(place && { place }) };
  const declared = declaredType(parameter);
  const undeclared = misfits(argument, declared, at);
  const promised = isPromised(argument);
  const around = conditionsAround(call);
  const item = implicitArguments(call) > 0 ? argument : undefined;
  const uses = usesOfParameter(parameter).filter(({ when }) => {
    const reached = whenCalled(when, action, call, item);
    return canHold(reached) === 'possible' && canHold(reached, around) !== 'impossible';
  });
  const ofUses = uses
    // One that contradicts the annotation is reported in the action
    .filter(use => fits(declared, use.type))
    .flatMap(use =>
      misfits(argument, use.type, at)
        .filter(({ kind }) => kind !== 'limit' || use.receiver !== 'tween' || !isSide(use.input))
        .map(misfit => ({
          misfit,
          use,
          fails:
            isRefused(misfit) ||
            (!promised &&
              misfit.kind === 'value' &&
              misfit.depth === use.depth &&
              fails(misfit.value, misfit.type, use.receiver, use.input)),
        }))
    );
  const problems = undeclared.map(misfit => {
    const isWhole = misfit.kind === 'value' && misfit.depth === 0;
    const certain = isWhole && (isEvent || ofUses.some(use => use.fails));
    return problemOf(misfit, certain ? 'error' : 'warning', parameter.name, owner);
  });
  if (undeclared.some(({ kind }) => kind !== 'unknown')) return problems;

  // Of several uses that do not get what they ask for, the one that fails
  const byPath = new Map<string, (typeof ofUses)[number]>();
  for (const each of ofUses) {
    const { misfit } = each;
    const key = 'name' in misfit ? `${misfit.path}.${misfit.name}` : misfit.path;
    const before = byPath.get(key);
    if (!before || (each.fails && !before.fails)) byPath.set(key, each);
  }
  const tweens = new Map(
    uses.flatMap(({ receiver, input, depth }) =>
      receiver === 'tween' && isSide(input) && depth === 0
        ? tweenProblems(input, argument).map(problem => [problem.path, problem] as const)
        : []
    )
  );
  return [
    ...problems,
    ...[...tweens.values()].map(problem =>
      refused(parameter.name, { ...problem, place: problem.place ?? place }, owner)
    ),
    ...[...byPath.values()].map(each =>
      problemOf(
        each.misfit,
        each.fails ? 'error' : 'warning',
        parameter.name,
        owner,
        describeUse(each.use)
      )
    ),
  ];
}

const describeUse = ({ receiver, input }: ParameterUse): string =>
  receiver === 'for'
    ? "the 'for' that goes through it"
    : receiver === OPERATOR
      ? `the operator '${input}' in it`
      : `'${input}' of '${receiver}'`;
