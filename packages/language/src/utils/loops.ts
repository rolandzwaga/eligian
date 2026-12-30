import type { AstNode } from 'langium';
import { type ForStatement, isForStatement } from '../generated/ast.js';

/** The `for` loops whose body has `node` in it, the innermost first. */
export const loopsAround = (node: AstNode): ForStatement[] => {
  const parent = node.$container;
  if (!parent) return [];
  const outer = loopsAround(parent);
  return isForStatement(parent) && node.$containerProperty === 'body' ? [parent, ...outer] : outer;
};
