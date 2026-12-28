/**
 * Declared parameter targets (spec 060 phase 1, FR-013, FR-029).
 *
 * `setParameter` / `animateParameter` name a parameter target that a
 * `CanvasController`, `LottieController` or `CssParameterController` registers
 * under its `target` argument. The declared targets of a Program or Library are the string-literal
 * `target` arguments of those `addController` calls in the document and in
 * every library it imports, directly or through another library (all actions,
 * private ones too).
 *
 * The set is open (anything may be a target) when a `target` argument is not a
 * string literal, or when a call attaches a host controller, which may register
 * targets itself. `PinnedLabelController`'s `target` names a projection target
 * it uses, so it never declares one.
 */

import { AstUtils } from 'langium';
import { hostControllers } from '../compiler/operations/host-operations.js';
import { isOperationCall, isProgram, isStringLiteral } from '../generated/ast.js';
import { type ActionScopeRoot, getLibraryImportsOf, type LibraryResolver } from './action-scope.js';
import { getOperationCallName } from './operation-call-utils.js';

/**
 * The controllers whose `target` argument declares a parameter target, each with the index of
 * that argument in the `addController` call (metadata: Canvas `renderer, target, …`; Lottie
 * `url, target`; CssParameter `target`).
 */
export const TARGET_ARGUMENT_INDEX = {
  CanvasController: 2,
  LottieController: 2,
  CssParameterController: 1,
} as const;

type TargetDeclaringController = keyof typeof TARGET_ARGUMENT_INDEX;

export interface DeclaredTargets {
  /** The literal target names, sorted and unique. */
  readonly names: readonly string[];
  /** Whether a non-literal target or a host controller call makes any name possible. */
  readonly open: boolean;
}

const DECLARING: ReadonlySet<string> = new Set(Object.keys(TARGET_ARGUMENT_INDEX));

/** The controllers whose target a `PinnedLabelController` may name (phase 3 FR-029). */
export const PROJECTION_DECLARING: ReadonlySet<TargetDeclaringController> = new Set([
  'CanvasController',
]);

/**
 * The parameter targets declared in `root` and the libraries it imports
 * (transitively; import cycles terminate, unresolved libraries contribute
 * nothing). Pure: reads the ASTs only. `declaring` names the controllers whose
 * `target` argument counts: all of {@link TARGET_ARGUMENT_INDEX} by default,
 * {@link PROJECTION_DECLARING} for a PinnedLabelController's target.
 */
export function declaredParameterTargets(
  root: ActionScopeRoot,
  resolveLibrary: LibraryResolver,
  declaring: ReadonlySet<string> = DECLARING
): DeclaredTargets {
  // Host controllers are declared by the program's extensions import; a library has none
  const hostNames = new Set(isProgram(root) ? hostControllers(root).map(c => c.name) : []);
  const names = new Set<string>();
  let open = false;

  const visited = new Set<string>();
  const work: ActionScopeRoot[] = [root];
  while (work.length > 0) {
    const current = work.pop()!;
    const uri = AstUtils.getDocument(current).uri;
    const key = uri.toString();
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);

    for (const node of AstUtils.streamAllContents(current)) {
      if (!isOperationCall(node) || getOperationCallName(node) !== 'addController') {
        continue;
      }
      const controller = node.args[0];
      if (!isStringLiteral(controller)) {
        continue;
      }
      if (declaring.has(controller.value)) {
        const target =
          node.args[TARGET_ARGUMENT_INDEX[controller.value as TargetDeclaringController]];
        if (target === undefined) {
          continue;
        }
        if (isStringLiteral(target)) {
          names.add(target.value);
        } else {
          open = true;
        }
      } else if (hostNames.has(controller.value)) {
        // FR-029: a host controller may register targets itself (only a call counts)
        open = true;
      }
    }

    for (const libraryImport of getLibraryImportsOf(current)) {
      // `path` is undefined in a partial AST (`import { a } from` while typing)
      const library = libraryImport.path ? resolveLibrary(uri, libraryImport.path) : undefined;
      if (library) {
        work.push(library);
      }
    }
  }

  return Object.freeze({ names: Object.freeze([...names].sort()), open });
}
