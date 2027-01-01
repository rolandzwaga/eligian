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
  type Parameter,
} from '../generated/ast.js';
import { findSimilar } from '../utils/similar-names.js';
import { engineFails } from './engine-failures.js';
import { declaredType } from './expression-types.js';
import { type Misfit, misfits, type Place } from './misfits.js';
import { type ParameterUse, usesOfParameter } from './parameter-uses.js';
import { parameterTypes } from './signature-types.js';
import { fits, fixedValues, jsonType, showType, type Type } from './types.js';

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
        `${subject} has no field '${misfit.name}'${why}`,
        misfit.written === undefined ? [] : [misfit.name]
      );
    }
    case 'unknown':
      return problem(`${subject} takes no field '${misfit.name}'`, misfit.suggestions);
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

/** What is wrong with the argument for the input at `index` of an operation or a controller. */
export function operationArgumentProblems(
  signature: OperationSignature,
  index: number,
  argument: Expression
): readonly ArgumentProblem[] {
  const input = signature.parameters[index];
  if (!input) return [];
  const { systemName } = signature;
  return misfits(argument, parameterTypes(signature)[index]).map(misfit => {
    const certain =
      misfit.kind === 'value' &&
      misfit.depth === 0 &&
      (isLiteral(argument) ||
        // Eligius' lint has an error for every value that is not in a fixed list
        (!isPromised(argument) &&
          (fixedValues(misfit.type) !== undefined ||
            fails(misfit.value, misfit.type, systemName, input.name))));
    return problemOf(misfit, certain ? 'error' : 'warning', input.name, `'${systemName}'`);
  });
}

/**
 * What is wrong with the value that `parameter` of `action` gets. A wrong type is an error when
 * the engine cannot do anything with it, and, for a parameter with an annotation, in a call that is
 * an event itself (`isEvent`). `place`: where to report it, when that is not the argument itself.
 */
export function actionArgumentProblems(
  action: ActionDefinition,
  parameter: Parameter,
  argument: Expression,
  isEvent: boolean,
  place?: Place
): readonly ArgumentProblem[] {
  const owner = `action '${action.name}'`;
  const at = { path: '', depth: 0, ...(place && { place }) };
  const declared = declaredType(parameter);
  const undeclared = misfits(argument, declared, at);
  const promised = isPromised(argument);
  const ofUses = usesOfParameter(parameter)
    // One that contradicts the annotation is reported in the action
    .filter(use => !use.depends && fits(declared, use.type))
    .flatMap(use =>
      misfits(argument, use.type, at).map(misfit => ({
        misfit,
        use,
        fails:
          !promised &&
          misfit.kind === 'value' &&
          misfit.depth === use.depth &&
          fails(misfit.value, misfit.type, use.receiver, use.input),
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
    const key = misfit.kind === 'value' ? misfit.path : `${misfit.path}.${misfit.name}`;
    const before = byPath.get(key);
    if (!before || (each.fails && !before.fails)) byPath.set(key, each);
  }
  return [
    ...problems,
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
  receiver === 'for' ? "the 'for' that goes through it" : `'${input}' of '${receiver}'`;
