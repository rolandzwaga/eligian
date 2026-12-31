import { type AstNode, AstUtils } from 'langium';
import {
  isParameterReference,
  isPropertyChainReference,
  isSystemPropertyReference,
  isVariableDeclaration,
  isVariableReference,
} from '../generated/ast.js';

/**
 * The first part of `expression` that is only known at runtime: a parameter,
 * a loop item (`@@item`), a property chain, or a constant holding one.
 */
export function runtimeValueIn(
  expression: AstNode,
  visiting = new Set<AstNode>()
): AstNode | undefined {
  for (const node of AstUtils.streamAst(expression)) {
    if (isParameterReference(node) || isSystemPropertyReference(node)) return node;
    if (isPropertyChainReference(node)) return node;
    if (isVariableReference(node)) {
      const declaration = node.variable?.ref;
      if (!isVariableDeclaration(declaration) || visiting.has(declaration)) continue;
      visiting.add(declaration);
      if (declaration.value && runtimeValueIn(declaration.value, visiting)) return node;
    }
  }
  return undefined;
}
