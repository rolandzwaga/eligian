/**
 * The CanvasController renderers a program reaches through its library
 * imports (spec 060 phase 3, FR-027).
 *
 * A library declares no renderers (it has no extensions import), so the
 * literal renderer names its actions attach are checked from every program
 * that imports them, against that program's extensions import.
 */

import { AstUtils, type URI, UriUtils } from 'langium';
import {
  type ActionDefinition,
  type ActionImport,
  isOperationCall,
  isStringLiteral,
  type LibraryImport,
  type Program,
} from '../generated/ast.js';
import { canvasRendererArgument } from '../validators/operation-call/renderer-validator.js';
import {
  findCallableAction,
  getActionScopeRoot,
  getCallableActions,
  getLibraryImportsOf,
  type LibraryResolver,
} from './action-scope.js';
import { getOperationCallName } from './operation-call-utils.js';

/** One literal renderer name a library action reached from a program attaches. */
export interface LibraryRendererUse {
  /** The program's import statement and the entry the action is reached through. */
  readonly libraryImport: LibraryImport;
  readonly entry: ActionImport;
  /** The library action that attaches the CanvasController. */
  readonly action: ActionDefinition;
  /** That action's library, relative to the program, forward slashes ("./inner.eligian"). */
  readonly libraryPath: string;
  /** The literal renderer name. */
  readonly renderer: string;
}

/**
 * The CanvasController renderer literals of every library action `program`
 * reaches: the actions its library imports name, and every action those call,
 * resolved as a call inside a library resolves (the callable actions of the
 * action's own root), through any depth. Pure: reads the ASTs only. Cycles
 * terminate (visited actions); an unresolved library or action contributes
 * nothing. Non-literal renderers are left to the library's own validation.
 */
export function libraryRendererUses(
  program: Program,
  resolveLibrary: LibraryResolver
): readonly LibraryRendererUse[] {
  const programUri = AstUtils.getDocument(program).uri;
  const uses: LibraryRendererUse[] = [];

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
          const renderer = canvasRendererArgument(call);
          if (renderer) {
            if (isStringLiteral(renderer)) {
              uses.push({
                libraryImport,
                entry,
                action,
                libraryPath: libraryPathOf(programUri, action),
                renderer: renderer.value,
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
