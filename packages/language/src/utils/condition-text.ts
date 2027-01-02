/**
 * The text of an expression, as the operations `when` and `evaluate` get it. Eligius' own parser reads it, so this is
 * what the engine makes of it.
 */
import {
  ExpressionError,
  findExpressionChains,
  type IExpressionChain,
  parseExpression,
} from 'eligius/metadata';

export interface ExpressionText {
  /** The property chains in it, in the order they are written; none when it does not parse */
  readonly chains: readonly IExpressionChain[];
  /** Why it does not parse */
  readonly problem?: string;
}

export function readExpression(text: string, operation = 'when'): ExpressionText {
  try {
    return { chains: findExpressionChains(parseExpression(text, operation)) };
  } catch (error) {
    return {
      chains: [],
      problem: error instanceof ExpressionError ? error.problem : String(error),
    };
  }
}

/** `text` with each of its property chains replaced by what `replace` gives for it */
export const replaceChains = (text: string, replace: (chain: string) => string): string =>
  readExpression(text).chains.reduceRight(
    (result, { chain, position }) =>
      result.slice(0, position) + replace(chain) + result.slice(position + chain.length),
    text
  );

/** `text` as a text in an expression: in single quotes where the engine then reads the same text */
export function quoted(text: string): string {
  const single = `'${text}'`;
  try {
    const node = parseExpression(single, 'when');
    const isSame =
      node.kind === 'operand' && node.operand.kind === 'literal' && node.operand.value === text;
    return isSame ? single : JSON.stringify(text);
  } catch {
    return JSON.stringify(text);
  }
}
