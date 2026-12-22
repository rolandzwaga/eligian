import { type AstNode, AstUtils } from 'langium';
import { findSimilar } from '../../compiler/utils/string-similarity.js';
import type { EligianServices } from '../../eligian-module.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import { type ActionDefinition, isActionDefinition } from '../../generated/ast.js';

/**
 * Find the action an operation call named `callName` refers to, from inside the
 * Program or Library containing `node`.
 *
 * Resolves against the same callable-action scope the scope provider uses for
 * linking (and the compiler uses for emission): the document's own actions (a
 * library's private helpers included) plus the actions it imports directly,
 * under their alias when aliased. Works for both Program and Library roots, so
 * a library calling an action it imports is recognised (Feature 032 US3).
 *
 * Shared by {@link OperationExistenceValidator} and {@link ParameterValidator}.
 *
 * @param services - Eligian services (for the scope provider)
 * @param callName - Name used in the OperationCall (could be an alias)
 * @param node - The call node (any node inside the calling document)
 * @returns The ActionDefinition if the name is a callable action, undefined otherwise
 */
export function findCallableActionByName(
  services: EligianServices,
  callName: string,
  node: AstNode
): ActionDefinition | undefined {
  const scopeProvider = services.references.ScopeProvider as EligianScopeProvider;
  return scopeProvider.findCallableAction(callName, node);
}

/**
 * The largest edit distance at which a name still counts as a typo of a name
 * with `length` characters. Two edits cover a swapped pair of letters
 * (`haer` → `hare`); in a name of three letters or fewer they would match
 * almost anything.
 */
function maxTypoDistance(length: number): number {
  if (length <= 3) return 1;
  return length <= 8 ? 2 : 3;
}

/**
 * The names close to the unresolved `callName` that a call at `node` could use,
 * closest first: the callable actions (see {@link findCallableActionByName})
 * plus `otherNames`, actions first at the same distance. The action whose body
 * contains `node` is left out, since calling it there is a recursion error.
 */
export function suggestCallNames(
  services: EligianServices,
  callName: string,
  node: AstNode,
  otherNames: readonly string[] = []
): string[] {
  const scopeProvider = services.references.ScopeProvider as EligianScopeProvider;
  const enclosingAction = AstUtils.getContainerOfType(node, isActionDefinition);
  const actionNames = scopeProvider
    .getCallableActions(node)
    .filter(callable => callable.action !== enclosingAction)
    .map(callable => callable.name);
  const candidates = new Set([...actionNames, ...otherNames]);
  return findSimilar(callName, candidates, 3, maxTypoDistance(callName.length));
}
