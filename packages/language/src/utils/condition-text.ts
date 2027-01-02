/**
 * The text of a condition, as the operation `when` gets it. Eligius' own parser reads it, so this is
 * what the engine makes of it.
 */
import {
  ExpressionError,
  findExpressionChains,
  type IExpressionChain,
  parseExpression,
} from 'eligius/metadata';

export interface ConditionText {
  /** The property chains in it, in the order they are written; none when it does not parse */
  readonly chains: readonly IExpressionChain[];
  /** Why it does not parse */
  readonly problem?: string;
}

export function readCondition(text: string): ConditionText {
  try {
    return { chains: findExpressionChains(parseExpression(text, 'when')) };
  } catch (error) {
    return {
      chains: [],
      problem: error instanceof ExpressionError ? error.problem : String(error),
    };
  }
}

/** `text` with each of its property chains replaced by what `replace` gives for it */
export const replaceChains = (text: string, replace: (chain: string) => string): string =>
  readCondition(text).chains.reduceRight(
    (result, { chain, position }) =>
      result.slice(0, position) + replace(chain) + result.slice(position + chain.length),
    text
  );

/** `text` as a text in a condition; undefined when Eligius would read another text, or none */
export function quoted(text: string): string | undefined {
  const quotedText = `'${text}'`;
  try {
    const node = parseExpression(quotedText, 'when');
    return node.kind === 'operand' && node.operand.kind === 'literal' && node.operand.value === text
      ? quotedText
      : undefined;
  } catch {
    return undefined;
  }
}
