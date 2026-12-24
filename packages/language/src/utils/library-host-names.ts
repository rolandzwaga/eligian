/**
 * The host renderers, choreographies and controllers a program reaches through its library
 * imports (renderers: spec 060 phase 3, FR-027).
 *
 * A library declares none (it has no extensions import), so the literal
 * names its actions use are checked from every program that imports them,
 * against that program's extensions import.
 */

import { AstUtils, type URI, UriUtils } from 'langium';
import {
  type ActionDefinition,
  type ActionImport,
  type Expression,
  isOperationCall,
  isStringLiteral,
  type LibraryImport,
  type OperationCall,
  type Program,
} from '../generated/ast.js';
import {
  findCallableAction,
  getActionScopeRoot,
  getCallableActions,
  getLibraryImportsOf,
  type LibraryResolver,
} from './action-scope.js';
import { getOperationCallName } from './operation-call-utils.js';

/** One literal host name used by a library action that a program reaches. */
export interface LibraryHostNameUse {
  /** The program's import statement and the entry the action is reached through. */
  readonly libraryImport: LibraryImport;
  readonly entry: ActionImport;
  /** The library action that uses the name. */
  readonly action: ActionDefinition;
  /** That action's library, relative to the program, forward slashes ("./inner.eligian"). */
  readonly libraryPath: string;
  /** The literal name. */
  readonly name: string;
}

/**
 * The host name literals (`nameArgument` gives the argument of a call that
 * holds one) of every library action `program` reaches: the actions its library imports name, and every action those call,
 * resolved as a call inside a library resolves (the callable actions of the
 * action's own root), through any depth. Pure: reads the ASTs only. Cycles
 * terminate (visited actions); an unresolved library or action contributes
 * nothing. Non-literal names are left to the library's own validation.
 */
export function libraryHostNameUses(
  program: Program,
  resolveLibrary: LibraryResolver,
  nameArgument: (call: OperationCall) => Expression | undefined
): readonly LibraryHostNameUse[] {
  const programUri = AstUtils.getDocument(program).uri;
  const uses: LibraryHostNameUse[] = [];

  for (const libraryImport of getLibraryImportsOf(program)) {
    // `path` is undefined in a partial AST (`import { a } from` while typing)
    if (!libraryImport.path) continue;
    const library = resolveLibrary(programUri, libraryImport.path);
    if (!library) continue;

    for (const entry of libraryImport.actions) {
      // The lookup rule of an import entry: the public action of that name
      const name = entry.action.$refText;
      const start = (library.actions ?? []).find(
        action => action.name === name && action.visibility !== 'private'
      );
      if (!start) continue;

      const visited = new Set<ActionDefinition>();
      const work: ActionDefinition[] = [start];
      while (work.length > 0) {
        const action = work.shift()!;
        if (visited.has(action)) continue;
        visited.add(action);

        const root = getActionScopeRoot(action);
        if (!root) continue;
        const callables = getCallableActions(root, resolveLibrary);
        for (const call of AstUtils.streamAllContents(action).filter(isOperationCall)) {
          const hostName = nameArgument(call);
          if (hostName) {
            if (isStringLiteral(hostName)) {
              uses.push({
                libraryImport,
                entry,
                action,
                libraryPath: libraryPathOf(programUri, action),
                name: hostName.value,
              });
            }
            continue;
          }
          const callee = findCallableAction(getOperationCallName(call), callables);
          if (callee) work.push(callee.action);
        }
      }
    }
  }

  return Object.freeze(uses);
}

/** The document of `action`, relative to the program's directory ("./lib.eligian"). */
function libraryPathOf(programUri: URI, action: ActionDefinition): string {
  const relative = UriUtils.relative(
    UriUtils.dirname(programUri),
    AstUtils.getDocument(action).uri
  );
  return relative.startsWith('.') ? relative : `./${relative}`;
}
