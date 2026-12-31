import { isPrimitiveType } from 'typir';
import { inferArgumentType } from '../../compiler/operations/validation/parameter-types.js';
import type { EligianServices } from '../../eligian-module.js';
import type { Expression } from '../../generated/ast.js';

/** The expressions whose type comes from what they refer to or what they compute */
const INFERRED_EXPRESSIONS: ReadonlySet<string> = new Set([
  'VariableReference',
  'ParameterReference',
  'BinaryExpression',
  'UnaryExpression',
]);

/** What {@link argumentType} gives for a value that fits every annotation, as far as is known */
export const UNKNOWN_TYPES: ReadonlySet<string> = new Set(['property-chain', 'null', 'unknown']);

/**
 * The type of an argument; `property-chain` when it is only known while the presentation plays.
 * Typir is only asked for what is not a literal: this runs for every call of a document.
 */
export function argumentType(services: EligianServices, arg: Expression): string {
  if (!INFERRED_EXPRESSIONS.has(arg.$type)) return inferArgumentType(arg);
  const type = services.typir.Inference.inferType(arg);
  return isPrimitiveType(type) ? type.getName() : 'property-chain';
}
