/** Whether the arguments of a call fit what they are used for (spec 070). */
import { type AstNode, AstUtils } from 'langium';
import type { OperationSignature } from '../compiler/operations/types.js';
import {
  type ActionDefinition,
  type Expression,
  isParameterReference,
  isVariableReference,
  type Parameter,
} from '../generated/ast.js';
import { findSimilar } from '../utils/similar-names.js';
import { engineFails } from './engine-failures.js';
import { declaredType, typeOf } from './expression-types.js';
import { type ParameterUse, usesOfParameter } from './parameter-uses.js';
import { parameterTypes } from './signature-types.js';
import { fits, fixedValues, jsonType, showType, type Type } from './types.js';

export interface ArgumentProblem {
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly suggestions: readonly string[];
}

/** `one of: append, prepend`, or `string | number` */
function expected(type: Type): string {
  const values = fixedValues(type);
  return values ? `one of: ${values.join(', ')}` : showType(type);
}

/** The value, when it is known, else its type */
const given = (type: Type): string =>
  type.kind === 'literal' ? JSON.stringify(type.value) : `a value of type ${showType(type)}`;

/** The texts of a fixed list that look like `value` */
function similarTo(value: Type, type: Type): readonly string[] {
  const texts = fixedValues(type)?.filter(each => typeof each === 'string');
  return texts && value.kind === 'literal' && typeof value.value === 'string'
    ? findSimilar(value.value, texts)
    : [];
}

const withSuggestions = (message: string, suggestions: readonly string[]) =>
  suggestions.length > 0 ? `${message}. Did you mean: ${suggestions.join(', ')}?` : message;

/** Whether the engine throws or does nothing when `value` comes to this use */
function fails(value: Type, { type, receiver, input }: ParameterUse): boolean {
  const json = jsonType(value);
  if (!json) return false;
  return engineFails(receiver, input, json === 'string' && fixedValues(type) ? 'unknown' : json);
}

/**
 * The value of the expression can be another one than its type says: a parameter with an annotation
 * gets what its callers give it.
 */
const isPromised = (expression: AstNode): boolean =>
  AstUtils.streamAst(expression).some(isParameterReference);

const isLiteral = (expression: Expression): boolean =>
  !isVariableReference(expression) &&
  !isPromised(expression) &&
  expression.$type !== 'BinaryExpression' &&
  expression.$type !== 'UnaryExpression';

/** What is wrong with the argument for the input at `index` of an operation or a controller. */
export function operationArgumentProblem(
  signature: OperationSignature,
  index: number,
  argument: Expression
): ArgumentProblem | undefined {
  const input = signature.parameters[index];
  const type = input && parameterTypes(signature)[index];
  const value = typeOf(argument);
  if (!type || fits(value, type)) return undefined;
  const use = { type, receiver: signature.systemName, input: input.name, depends: false };
  // Eligius' lint has an error for every value that is not in a fixed list
  const certain =
    isLiteral(argument) ||
    (!isPromised(argument) && (fixedValues(type) !== undefined || fails(value, use)));
  const suggestions = similarTo(value, type);
  return {
    severity: certain ? 'error' : 'warning',
    message: withSuggestions(
      `Parameter '${input.name}' of '${signature.systemName}' expects ${expected(type)}; got ${given(value)}`,
      suggestions
    ),
    suggestions,
  };
}

/**
 * What is wrong with the value that `parameter` of `action` gets. A wrong type is an error when
 * the engine cannot do anything with it, and, for a parameter with an annotation, in a call that is
 * an event itself (`isEvent`).
 */
export function actionArgumentProblem(
  action: ActionDefinition,
  parameter: Parameter,
  argument: Expression,
  isEvent: boolean
): ArgumentProblem | undefined {
  const value = typeOf(argument);
  const declared = declaredType(parameter);
  const uses = usesOfParameter(parameter).filter(
    // One that contradicts the annotation is reported in the action
    use => !use.depends && fits(declared, use.type)
  );
  const misfits = uses.filter(use => !fits(value, use.type));
  const failing = isPromised(argument) ? undefined : misfits.find(use => fails(value, use));
  const use = failing ?? misfits[0];
  const fitsDeclared = fits(value, declared);
  if (fitsDeclared && !use) return undefined;

  const name = `Parameter '${parameter.name}' of action '${action.name}'`;
  const severity = failing || (!fitsDeclared && isEvent) ? 'error' : 'warning';
  if (!fitsDeclared) {
    const message = `${name} expects ${expected(declared)}; got ${given(value)}`;
    return { severity, message, suggestions: [] };
  }
  const suggestions = similarTo(value, use.type);
  return {
    severity,
    message: withSuggestions(
      `${name} gets ${given(value)}, but ${describeUse(use)} expects ${expected(use.type)}`,
      suggestions
    ),
    suggestions,
  };
}

const describeUse = ({ receiver, input }: ParameterUse): string =>
  receiver === 'for' ? "the 'for' that goes through it" : `'${input}' of '${receiver}'`;
