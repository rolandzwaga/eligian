/** The constants that are declared in the blocks around a node. */
import type { AstNode } from 'langium';
import {
  isLibrary,
  isProgram,
  isSequenceBlock,
  isVariableDeclaration,
  type VariableDeclaration,
} from '../generated/ast.js';
import { operationListInfo, operationListOf } from './operation-lists.js';

/**
 * The consts of the blocks around `node` that are declared before it, nearest first. Those of the
 * program are not among them. A name can be in the list more than once: the first one counts.
 */
export function localConstantsBefore(node: AstNode): VariableDeclaration[] {
  const parent = node.$container;
  return parent && !isProgram(parent) && !isLibrary(parent)
    ? [...precedingDeclarations(node, parent), ...localConstantsBefore(parent)]
    : [];
}

/**
 * The name of the engine variable that holds a const whose value is only known while playing. The
 * engine has one set of variables per action, so a const with the name of one around it gets a
 * name of its own: it must not change that one.
 */
export function runtimeVariableName(declaration: VariableDeclaration): string {
  const { name } = declaration;
  const hidden = localConstantsBefore(declaration).filter(outer => outer.name === name).length;
  return hidden === 0 ? name : `__eligian_${hidden}_${name}`;
}

/**
 * The const declarations that precede `child` in the statement list of
 * `parent` holding it, nearest first. Empty when `child` is not held in a
 * list (e.g. an if condition). Only statement lists can hold
 * VariableDeclarations, so any other list (call arguments, object literal
 * properties) contributes nothing.
 */
function precedingDeclarations(child: AstNode, parent: AstNode): VariableDeclaration[] {
  const index = child.$containerIndex;
  const property = child.$containerProperty;
  if (index === undefined || property === undefined) {
    return [];
  }
  const siblings = (parent as unknown as Record<string, unknown>)[property];
  if (!Array.isArray(siblings)) {
    return [];
  }
  const declarations: VariableDeclaration[] = [];
  for (let i = index - 1; i >= 0; i--) {
    const sibling: unknown = siblings[i];
    if (isVariableDeclaration(sibling)) {
      declarations.push(sibling);
    }
  }
  // An end block also sees the consts of its start block, last first.
  // (The `then` of a sequence does not see the consts of its `each`: every item has its own.)
  const list = isSequenceBlock(parent) ? undefined : operationListInfo(parent, property);
  const startList = list?.isEnd && list.pair ? operationListOf(parent, list.pair) : undefined;
  if (startList) {
    for (let i = startList.length - 1; i >= 0; i--) {
      const statement = startList[i];
      if (isVariableDeclaration(statement)) {
        declarations.push(statement);
      }
    }
  }
  return declarations;
}
