/**
 * Route names in the source (spec 061 phase 2): `navigate to route "<name>"`
 * and the first argument of `navigateToRoute(…)`, with the name each evaluates
 * to at compile time. Pure helpers, no state.
 */
import { type AstNode, AstUtils, type LangiumDocuments } from 'langium';
import { constantsReferencedBy, evaluateExpression } from '../compiler/expression-evaluator.js';
import { findSimilar } from '../compiler/utils/string-similarity.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  type ActionDefinition,
  type Expression,
  type InteractionStatement,
  isInteractionStatement,
  isOperationCall,
  isProgram,
  isVariableReference,
  type Library,
  type OperationCall,
  type Program,
} from '../generated/ast.js';
import { getActionScopeRoot } from '../utils/action-scope.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { diagnosticCode } from './codes.js';

/** The codes a library gets only from the programs that import it. */
export const IMPORTER_DRIVEN_CODES: ReadonlySet<string> = new Set([
  diagnosticCode('route-unknown'),
  diagnosticCode('route-navigation-reruns'),
]);

/** A route name in the source: the verb's string or `navigateToRoute`'s first argument. */
export interface RouteReference {
  readonly node: InteractionStatement | Expression;
  readonly property?: 'routeName';
  /** The name, or undefined when it is not known at compile time (a parameter, a chain). */
  readonly name: string | undefined;
  /** The constant the name came from (`r` for `@r`), for the message. */
  readonly constant?: string;
}

/** The route reference of an interaction (route form) or a `navigateToRoute` call; undefined otherwise. */
export function routeReferenceOf(
  node: InteractionStatement | OperationCall
): RouteReference | undefined {
  if (isInteractionStatement(node)) {
    if (node.routeName === undefined) return undefined;
    return { node, property: 'routeName', name: node.routeName };
  }
  if (getOperationCallName(node) !== 'navigateToRoute') return undefined;
  const argument = node.args[0];
  if (argument === undefined) return undefined;
  const name = constantString(argument);
  return isVariableReference(argument)
    ? { node: argument, name, constant: argument.variable.$refText }
    : { node: argument, name };
}

/**
 * The string `expression` folds to, with the evaluator the compiler inlines constants with
 * (`"a"`, `@a`, `"a" + @b`); undefined for a runtime value or another type.
 */
export function constantString(expression: Expression | undefined): string | undefined {
  if (expression === undefined) return undefined;
  const { value } = evaluateExpression(expression, constantsReferencedBy(expression));
  return typeof value === 'string' ? value : undefined;
}

/** Every route reference under `root` (an action, a program). */
export function routeReferencesIn(root: AstNode): RouteReference[] {
  const references: RouteReference[] = [];
  for (const node of AstUtils.streamAst(root)) {
    if (!isInteractionStatement(node) && !isOperationCall(node)) continue;
    const reference = routeReferenceOf(node);
    if (reference) references.push(reference);
  }
  return references;
}

/**
 * The actions the compiler emits for `program` (the set of
 * `resolveActionScopes`): its own and imported actions, called or not, and
 * transitively the actions those call, each call resolved in the scope of the
 * document it is in.
 */
export function reachedActions(
  program: Program,
  scope: EligianScopeProvider
): ReadonlySet<ActionDefinition> {
  // A Set iterates the actions added while it is iterated, each once
  const reached = new Set(scope.getCallableActions(program).map(({ action }) => action));
  for (const action of reached) {
    for (const call of AstUtils.streamAst(action).filter(isOperationCall)) {
      const callee = scope.findCallableAction(getOperationCallName(call), call);
      if (callee) reached.add(callee);
    }
  }
  return reached;
}

/** The programs among `documents` that reach an action of `library`, sorted by URI. */
export function importingPrograms(
  library: Library,
  documents: LangiumDocuments,
  scope: EligianScopeProvider
): Program[] {
  return documents.all
    .map(document => document.parseResult.value)
    .filter(isProgram)
    .filter(program =>
      [...reachedActions(program, scope)].some(action => getActionScopeRoot(action) === library)
    )
    .toArray()
    .map(program => ({ program, uri: AstUtils.getDocument(program).uri.toString() }))
    .sort((a, b) => (a.uri < b.uri ? -1 : 1))
    .map(({ program }) => program);
}

/**
 * The `route-navigation-reruns` message. `reason` is the list the engine runs
 * on its own; `importers` are the programs that reach the library call.
 */
export function navigationRerunsMessage(reason: string, importers?: readonly string[]): string {
  const where =
    importers === undefined ? '' : ` (this library is imported by ${importers.join(', ')})`;
  return `navigateToRoute in ${reason}${where} runs again on every seek and deep link and overrides where the user navigated. Navigate from a click (on click "<sel>" navigate to route "<name>") or from an event action on timeline-complete.`;
}

/** `Did you mean: 'a', 'b'?` with the routes similar to `name`; undefined without one. */
function didYouMean(name: string, routes: readonly string[]): string | undefined {
  const similar = findSimilar(name, routes);
  return similar.length > 0
    ? `Did you mean: ${similar.map(route => `'${route}'`).join(', ')}?`
    : undefined;
}

/** The `route-menu-unknown-route` message; `routes` are the declared names, at least one. */
export function unknownMenuRouteMessage(name: string, routes: readonly string[]): string {
  const known = routes.map(route => `'${route}'`).join(', ');
  const message = `The layout has data-route="${name}", which names no route of this program, so the menu fails at runtime. Known routes: ${known}.`;
  const suggestion = didYouMean(name, routes);
  return suggestion === undefined ? message : `${message} ${suggestion}`;
}

/**
 * The `route-unknown` message. `routes` are the declared names to suggest
 * from; `importers` are the programs that import the library the name is in.
 */
export function unknownRouteMessage(
  name: string,
  routes: readonly string[],
  context: { constant?: string; importers?: readonly string[] } = {}
): string {
  let message = `Unknown route '${name}'`;
  if (context.constant !== undefined) message += ` (the value of @${context.constant})`;
  if (context.importers !== undefined) {
    message += ` (this library is imported by ${context.importers.join(', ')}, where no route has that name)`;
  }
  message += '.';
  if (routes.length === 0) {
    return `${message} The program declares no route. Declare one in a timeline body: route "<name>" at <time>`;
  }
  const suggestion = didYouMean(name, routes);
  return suggestion === undefined ? message : `${message} ${suggestion}`;
}
