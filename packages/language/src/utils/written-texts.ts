/** The texts of `when("…")` and `evaluate({ name: "…" })` that are written by hand. */
import { type Expression, isObjectLiteral, type OperationCall } from '../generated/ast.js';
import { constantString } from '../validators/route-references.js';
import { type ExpressionText, readExpression } from './condition-text.js';
import { getOperationCallName } from './operation-call-utils.js';

export function writtenTexts(
  call: OperationCall
): readonly (ExpressionText & { readonly expression: Expression })[] {
  const name = getOperationCallName(call);
  if (name !== 'when' && name !== 'evaluate') return [];
  const [argument] = call.args;
  const expressions =
    name === 'when'
      ? [argument]
      : isObjectLiteral(argument)
        ? argument.properties.map(({ value }) => value)
        : [];
  return expressions.flatMap(expression => {
    const text = constantString(expression);
    return text === undefined ? [] : [{ expression, ...readExpression(text, name) }];
  });
}
