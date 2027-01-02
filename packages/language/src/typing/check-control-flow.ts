/** Whether a value fits as the condition of an `if`, and as what a `for` goes through. */
import {
  type Expression,
  isPropertyChainReference,
  isSystemPropertyReference,
} from '../generated/ast.js';
import { type ArgumentProblem, expected } from './check-arguments.js';
import { typeOf } from './expression-types.js';
import { jsonType, members } from './types.js';

type Problem = Pick<ArgumentProblem, 'severity' | 'message'>;

/** What JSON calls a value that is written in the program; undefined for one that is read. */
export const writtenType = (expression: Expression): ReturnType<typeof jsonType> =>
  isPropertyChainReference(expression) || isSystemPropertyReference(expression)
    ? undefined
    : jsonType(typeOf(expression));

/** The engine takes any value as a condition, so this is never an error. */
export function conditionProblem(condition: Expression): Problem | undefined {
  const type = writtenType(condition);
  return type === undefined || type === 'boolean'
    ? undefined
    : { severity: 'warning', message: `If condition should be boolean type, got '${type}'` };
}

/**
 * An error for what is written in the program, and a warning for `$operationdata.scrollX`: a value
 * that Eligius leaves there, and that is no list.
 */
export function collectionProblem(collection: Expression): Problem | undefined {
  if (!isPropertyChainReference(collection)) {
    const type = writtenType(collection);
    return type === undefined || type === 'array'
      ? undefined
      : { severity: 'error', message: `For loop collection must be array type, got '${type}'` };
  }
  const type = typeOf(collection);
  return members(type).some(({ kind }) => kind === 'list' || kind === 'any')
    ? undefined
    : { severity: 'warning', message: `A 'for' goes through a list; this is ${expected(type)}` };
}
