/** Condition transformation (Langium Expression → Eligius `when` expression string). */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type { Expression } from '../../generated/ast.js';
import { expressionText } from './expression-text.js';
import { transformExpression } from './expression-transformer.js';
import { createEmptyScope, type ScopeContext } from './scope.js';

/**
 * Transform an `if` condition → Eligius `when` expression string.
 *
 * Literal sub-expressions are folded at compile time. A condition that folds entirely
 * becomes `'true'` or `'false'` (the Eligius keywords, as an expression string).
 */
export const transformCondition = (
  expr: Expression,
  scope: ScopeContext = createEmptyScope()
): Effect.Effect<string, TransformError> =>
  Effect.map(expressionText(expr, scope, transformExpression), part =>
    part.kind === 'literal' ? String(Boolean(part.value)) : part.text
  );
