/**
 * Constants that refer to themselves: `const a = @a`, or `const a = @b` with `const b = @a`. The
 * scope provider makes every constant of a program visible, whatever the order, so the grammar
 * allows them. They have no value.
 */

import { AstUtils } from 'langium';
import { isVariableReference, type VariableDeclaration } from '../generated/ast.js';

/** Consts directly referenced (anywhere) in the value of `decl`. */
function referencedConsts(decl: VariableDeclaration): VariableDeclaration[] {
  if (!decl.value) {
    return [];
  }
  const result: VariableDeclaration[] = [];
  for (const node of AstUtils.streamAst(decl.value)) {
    if (isVariableReference(node)) {
      const target = node.variable?.ref;
      if (target) {
        result.push(target);
      }
    }
  }
  return result;
}

/**
 * Find a reference cycle that runs through `decl`.
 *
 * @returns The cycle as a path that starts and ends with `decl` (`[a, b, a]`), or
 *          `undefined` when `decl` is not part of a cycle. A const that only references a
 *          cycle without being part of it (`const c = @a` with `const a = @a`) is not
 *          cyclic itself.
 */
export function findConstCycle(decl: VariableDeclaration): VariableDeclaration[] | undefined {
  const visited = new Set<VariableDeclaration>();

  const search = (
    current: VariableDeclaration,
    path: VariableDeclaration[]
  ): VariableDeclaration[] | undefined => {
    for (const next of referencedConsts(current)) {
      if (next === decl) {
        return [...path, decl];
      }
      if (!visited.has(next)) {
        visited.add(next);
        const found = search(next, [...path, next]);
        if (found) {
          return found;
        }
      }
    }
    return undefined;
  };

  return search(decl, [decl]);
}

/** Render a cycle path as `a -> b -> a`. */
export function formatConstCycle(cycle: readonly VariableDeclaration[]): string {
  return cycle.map(decl => decl.name).join(' -> ');
}
