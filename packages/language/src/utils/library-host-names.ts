/**
 * The host renderers, choreographies, controllers and operations a program reaches through its
 * library imports (renderers: spec 060 phase 3, FR-027).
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
import { actionsStartedBy } from './started-actions.js';

/** A library action that a program reaches. */
export interface ReachedAction {
  /** The program's import statement and the entry the action is reached through. */
  readonly libraryImport: LibraryImport;
  readonly entry: ActionImport;
  readonly action: ActionDefinition;
  /** That action's library, relative to the program, forward slashes ("./inner.eligian"). */
  readonly libraryPath: string;
}

/** One call in a library action that a program reaches. */
export interface LibraryCall extends ReachedAction {
  readonly call: OperationCall;
  /** The action it calls; undefined for an operation, and for an unknown name. */
  readonly callee: ActionDefinition | undefined;
  /** The callee, and the actions it lists for a controller. */
  readonly starts: readonly ActionDefinition[];
}

/** One literal host name used by a library action that a program reaches. */
export interface LibraryHostNameUse extends LibraryCall {
  /** The literal name. */
  readonly name: string;
}

/**
 * The host name literals (`nameArgument` gives the argument of a call that
 * holds one) among `calls`. Non-literal names are left to the library's own
 * validation.
 */
export function libraryHostNameUses(
  calls: readonly LibraryCall[],
  nameArgument: (call: OperationCall) => Expression | undefined
): readonly LibraryHostNameUse[] {
  return Object.freeze(
    calls.flatMap(use => {
      const hostName = nameArgument(use.call);
      return hostName && isStringLiteral(hostName) ? [{ ...use, name: hostName.value }] : [];
    })
  );
}

/** The calls in `action`, each with the action it calls in the scope of its own document. */
function callsOf(
  action: ActionDefinition,
  resolveLibrary: LibraryResolver
): Pick<LibraryCall, 'call' | 'callee' | 'starts'>[] {
  const root = getActionScopeRoot(action);
  if (!root) return [];
  const callables = getCallableActions(root, resolveLibrary);
  const find = (name: string) => findCallableAction(name, callables)?.action;
  return AstUtils.streamAllContents(action)
    .filter(isOperationCall)
    .map(call => ({
      call,
      callee: find(getOperationCallName(call)),
      starts: actionsStartedBy(call, find),
    }))
    .toArray();
}

/** The calls of every library action `program` reaches ({@link libraryActions}). */
export const libraryCalls = (
  program: Program,
  resolveLibrary: LibraryResolver
): readonly LibraryCall[] =>
  Object.freeze(
    libraryActions(program, resolveLibrary).flatMap(reached =>
      callsOf(reached.action, resolveLibrary).map(call => ({ ...reached, ...call }))
    )
  );

/**
 * Every library action `program` reaches: the actions its library imports name, and
 * every action those start, resolved as a call inside a library resolves (the callable actions of
 * the action's own root), through any depth. Pure: reads the ASTs only. Cycles terminate (visited
 * actions); an unresolved library or action contributes nothing.
 */
export function libraryActions(
  program: Program,
  resolveLibrary: LibraryResolver
): readonly ReachedAction[] {
  const programUri = AstUtils.getDocument(program).uri;
  const reached: ReachedAction[] = [];

  for (const libraryImport of getLibraryImportsOf(program)) {
    // `path` is undefined in a partial AST (`import { a } from` while typing)
    if (!libraryImport.path) continue;
    const library = resolveLibrary(programUri, libraryImport.path);
    if (!library) continue;

    for (const entry of libraryImport.actions) {
      // The lookup rule of an import entry: the public action of that name
      const name = entry.action?.$refText;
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

        reached.push({
          libraryImport,
          entry,
          action,
          libraryPath: libraryPathOf(programUri, action),
        });
        work.push(...callsOf(action, resolveLibrary).flatMap(({ starts }) => starts));
      }
    }
  }

  return Object.freeze(reached);
}

/** The document of `action`, relative to the program's directory ("./lib.eligian"). */
function libraryPathOf(programUri: URI, action: ActionDefinition): string {
  const relative = UriUtils.relative(
    UriUtils.dirname(programUri),
    AstUtils.getDocument(action).uri
  );
  return relative.startsWith('.') ? relative : `./${relative}`;
}
