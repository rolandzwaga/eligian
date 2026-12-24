import {
  type AstNode,
  AstUtils,
  type Properties,
  UriUtils,
  type ValidationAcceptor,
} from 'langium';
import { mapProviderToTimelineType } from '../compiler/transformers/config-builder.js';
import { timelineUri } from '../compiler/transformers/navigate-operations.js';
import {
  programRoutes,
  reportedElsewhere,
  resolveRouteTime,
  routeTimeUnknownMessage,
} from '../compiler/transformers/route-times.js';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import { formatSeconds } from '../compiler/transformers/time-schedule.js';
import { layoutElementsOf } from '../css/selector-sources.js';
import type { EligianServices } from '../eligian-module.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  type Expression,
  type InteractionStatement,
  isBooleanLiteral,
  isNullLiteral,
  isTimeline,
  isTimelineLifecycle,
  type Library,
  type OperationCall,
  type Program,
  type RouteDeclaration,
  type Timeline,
} from '../generated/ast.js';
import { getActionScopeRoot } from '../utils/action-scope.js';
import { type ActionLookup, automaticNavigations } from '../utils/automatic-lists.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { getTimelines } from '../utils/program-helpers.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import type { LabelParameterValidator } from './operation-call/label-parameter-validator.js';
import {
  constantString,
  importingPrograms,
  navigationRerunsMessage,
  type RouteReference,
  reachedActions,
  routeReferenceOf,
  routeReferencesIn,
  unknownMenuRouteMessage,
  unknownRouteMessage,
} from './route-references.js';

/** Eligius' route name rule: the name stands in a URL hash (`#/<name>`) unencoded. */
const ROUTE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;

/** The names of the program's routes. A route without a name is a partial AST (recovered after a syntax error). */
function routeNames(program: Program): string[] {
  return programRoutes(program)
    .map(route => route.name)
    .filter(name => name !== undefined);
}

/**
 * The timeline whose body `node` stands in, when that timeline ends at once and
 * nothing restarts it, so the presentation is stopped by the time a user acts.
 * Undefined in an action, which has no timeline of its own, and in `on leave`,
 * whose listeners live on in the next timeline.
 */
function stoppedHubOf(node: AstNode): Timeline | undefined {
  const timeline = AstUtils.getContainerOfType(node, isTimeline);
  if (!timeline || timeline.events.length > 0) return undefined;
  if (timeline.duration !== undefined || timeline.loop) return undefined;
  if (mapProviderToTimelineType(timeline.provider) !== 'animation') return undefined;
  // A keyboard timeline keeps listening to the arrow keys: it is never stopped by its end
  if (timeline.provider === 'keyboard') return undefined;
  const block = AstUtils.getContainerOfType(node, isTimelineLifecycle);
  return block?.kind === 'leave' ? undefined : timeline;
}

/** Whether a `play` argument is certain not to start playback: the engine plays only on `true`. */
function neverPlays(play: Expression | undefined): boolean {
  return play === undefined || isNullLiteral(play) || (isBooleanLiteral(play) && !play.value);
}

/** Whether the timeline of `route` has events, so there is something to play. */
function hasEvents(route: RouteDeclaration): boolean {
  return route.$container.events.length > 0;
}

/**
 * Validates route declarations (spec 061: `route "<name>" at <time>` in a
 * timeline body) and the route names that navigations use.
 *
 * - Per route: the name is a valid Eligius route name (FR-020), a `label key`
 *   is a key of the imported locales (FR-024).
 * - Per program (each timeline with routes resolved once): an unknown time
 *   (FR-010), a time outside the timeline (FR-022), a name used before
 *   (FR-021), a position another route of the same timeline uri has (FR-023)
 *   and a home route that is not where the presentation starts (FR-037). A
 *   route whose time does not resolve gets only the unknown-time diagnostic,
 *   or none when an existing check reports a node of its time (FR-026).
 * - Per navigation (phase 2): `navigate to route "<name>"` and
 *   `navigateToRoute("<name>")` name a route of the program; in a library, of
 *   every program that reaches the action. A `navigateToRoute` the engine runs
 *   on its own gets a warning, in a library too (FR-029).
 * - Per `addController` (phase 2): the menu of a `NavigationController` is empty
 *   in a program without routes (FR-030); a `data-route` of the layout that
 *   names no route makes the menu fail (phase 4, FR-043).
 * - Per navigation and menu (phase 4): in a timeline that ends at once, one that
 *   does not ask for playback leaves the chapter stopped (FR-040, FR-045).
 */
export class RouteValidator extends BaseValidator {
  constructor(
    services: EligianServices,
    private readonly labels: LabelParameterValidator
  ) {
    super(services);
  }

  checkRouteName(route: RouteDeclaration, accept: ValidationAcceptor): void {
    // Partial AST (recovered after a syntax error): the parse error is enough.
    if (route.name === undefined) return;
    if (ROUTE_NAME_PATTERN.test(route.name)) return;
    accept(
      'error',
      `Route name '${route.name}' is not valid: a route name starts with a letter or digit and contains only letters, digits, '.', '_', '~' and '-', so it can stand in a URL hash (#/<name>) unencoded`,
      { node: route, property: 'name', code: diagnosticCode('route-name-invalid') }
    );
  }

  checkRouteLabelKey(route: RouteDeclaration, accept: ValidationAcceptor): void {
    if (route.translationKey === undefined) return;
    this.labels.checkTranslationKey(route, 'translationKey', route.translationKey, accept);
  }

  checkProgramRoutes(program: Program, accept: ValidationAcceptor): void {
    const routes = programRoutes(program);
    if (routes.length === 0) return;

    this.checkDuplicateNames(routes, accept);

    const positions = new Map<RouteDeclaration, number>();
    const taken = new Map<string, Map<number, RouteDeclaration>>();
    for (const timeline of getTimelines(program)) {
      if (timeline.routes.length === 0) continue;
      const resolved = resolveTimelineTimes(timeline);
      const isMedia = mapProviderToTimelineType(timeline.provider) === 'mediaplayer';
      const uri = timelineUri(timeline);
      const onUri = taken.get(uri) ?? new Map<number, RouteDeclaration>();
      taken.set(uri, onUri);

      for (const route of timeline.routes) {
        if (route.name === undefined || route.time === undefined) continue;
        const position = resolveRouteTime(route, resolved);
        if (position === undefined) {
          if (!reportedElsewhere(route.time)) {
            accept('error', routeTimeUnknownMessage(route.name), {
              node: route,
              property: 'time',
              code: diagnosticCode('route-time-unknown'),
            });
          }
          continue;
        }
        positions.set(route, position);

        if (position < 0) {
          this.reportOutOfRange(
            route,
            `Route '${route.name}' at ${formatSeconds(position)} lies before the start (0s) of timeline "${timeline.name}"`,
            accept
          );
        } else if (!isMedia && resolved.duration !== undefined && position > resolved.duration) {
          this.reportOutOfRange(
            route,
            `Route '${route.name}' at ${formatSeconds(position)} lies outside timeline "${timeline.name}" (0s..${formatSeconds(resolved.duration)})`,
            accept
          );
        }

        const earlier = onUri.get(position);
        if (earlier) {
          const other =
            earlier.$container !== timeline ? ` on timeline "${earlier.$container.name}"` : '';
          accept(
            'error',
            `Route '${route.name}' lies at ${formatSeconds(position)} on timeline "${timeline.name}", like route '${earlier.name}'${other}: two routes on one timeline cannot share a position`,
            { node: route, property: 'time', code: diagnosticCode('route-position-shared') }
          );
        } else {
          onUri.set(position, route);
        }
      }
    }

    this.checkHomeRoute(program, routes[0], positions.get(routes[0]), accept);
  }

  /**
   * Phase 2, FR-010 / FR-011: the name of `navigate to route "<name>"`, or the
   * literal or constant given to `navigateToRoute`, is a route of the program.
   */
  checkRouteReference(
    node: InteractionStatement | OperationCall,
    accept: ValidationAcceptor
  ): void {
    const reference = routeReferenceOf(node);
    if (reference?.name === undefined) return;
    const program = this.getProgram(node);
    if (!program) return;

    const routes = routeNames(program);
    if (routes.includes(reference.name)) return;
    this.reportUnknownRoute(
      reference,
      unknownRouteMessage(reference.name, routes, { constant: reference.constant }),
      accept
    );
  }

  /**
   * Phase 4, FR-040: `navigate to route "<name>"` without `play` in a timeline
   * that ends at once. An unknown name is left to checkRouteReference.
   */
  checkStoppedNavigation(interaction: InteractionStatement, accept: ValidationAcceptor): void {
    const { routeName } = interaction;
    if (routeName === undefined || interaction.play || !stoppedHubOf(interaction)) return;
    const program = this.getProgram(interaction);
    const route = program && programRoutes(program).find(({ name }) => name === routeName);
    if (!route || !hasEvents(route)) return;
    accept(
      'warning',
      `This timeline ends at once, so '${routeName}' stays stopped at its start: navigate to route keeps the play state. Add the suffix play: navigate to route "${routeName}" play`,
      { node: interaction, code: diagnosticCode('route-navigation-stays-stopped') }
    );
  }

  /**
   * `addController("NavigationController")`, the name a literal or a constant:
   * in a program that declares no route (phase 2, FR-030), with a layout that
   * names an unknown route (phase 4, FR-043), and without `play` in a timeline
   * that ends at once (phase 4, FR-045). A library is not checked:
   * whether there are routes depends on the program that imports it.
   */
  checkNavigationController(call: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(call) !== 'addController') return;
    const controller = call.args[0];
    if (constantString(controller) !== 'NavigationController') return;
    const program = this.getProgram(call);
    if (!program) return;
    const routes = programRoutes(program);
    if (routes.length === 0) {
      accept(
        'warning',
        `NavigationController renders a menu of the program's routes, and this program declares none, so the menu is empty. Declare routes in a timeline body: route "<name>" at <time>.`,
        { node: controller, code: diagnosticCode('navigation-controller-without-routes') }
      );
      return;
    }
    this.checkMenuRoutes(call, program, accept);
    if (!neverPlays(call.args[1]) || !stoppedHubOf(call) || !routes.some(hasEvents)) return;
    accept(
      'warning',
      'This timeline ends at once, so a chapter opened from this menu stays stopped at its start. Set play to true: addController("NavigationController", true)',
      { node: call, code: diagnosticCode('route-navigation-stays-stopped') }
    );
  }

  /** Phase 4, FR-043: each `data-route` of the program's layout names one of its routes. */
  private checkMenuRoutes(call: OperationCall, program: Program, accept: ValidationAcceptor): void {
    const routes = routeNames(program);
    // Partial AST (recovered after a syntax error): no route has a name
    if (routes.length === 0) return;
    const documentUri = AstUtils.getDocument(program).uri.toString();
    const layout = layoutElementsOf(this.services, program, documentUri);
    if (!layout) return;
    for (const name of layout.routeNames) {
      if (routes.includes(name)) continue;
      accept('warning', unknownMenuRouteMessage(name, routes), {
        node: call,
        code: diagnosticCode('route-menu-unknown-route'),
      });
    }
  }

  /**
   * Phase 2, FR-029: a `navigateToRoute` of this program in a list the engine
   * runs on its own (timeline events, `on enter` / `on leave`, `init`, some
   * engine events, and what those reach). One in a library is reported there.
   */
  checkAutomaticNavigations(program: Program, accept: ValidationAcceptor): void {
    for (const [call, reason] of automaticNavigations(program, this.actionLookup())) {
      if (getActionScopeRoot(call) !== program) continue;
      this.reportRerun(call, navigationRerunsMessage(reason), accept);
    }
  }

  /**
   * Phase 2, FR-028 b and FR-029: a library has no routes and no timelines, so
   * the navigations in its actions are checked against every program that
   * reaches them. One error per unknown name in the source, listing the programs
   * without such a route, and one warning per call that a program runs on its
   * own, listing those programs.
   */
  checkLibraryRoutes(library: Library, accept: ValidationAcceptor): void {
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const documents = this.services.shared.workspace.LangiumDocuments;
    const directory = UriUtils.dirname(AstUtils.getDocument(library).uri);

    const unknown = new Map<
      AstNode,
      { reference: RouteReference; name: string; importers: string[]; routes: Set<string> }
    >();
    const reruns = new Map<OperationCall, { reason: string; importers: string[] }>();
    for (const program of importingPrograms(library, documents, scope)) {
      const routes = routeNames(program);
      const importer = UriUtils.relative(directory, AstUtils.getDocument(program).uri);
      for (const action of reachedActions(program, scope)) {
        if (getActionScopeRoot(action) !== library) continue;
        for (const reference of routeReferencesIn(action)) {
          const { node, name } = reference;
          if (name === undefined || routes.includes(name)) continue;
          const entry = unknown.get(node) ?? { reference, name, importers: [], routes: new Set() };
          entry.importers.push(importer);
          for (const route of routes) entry.routes.add(route);
          unknown.set(node, entry);
        }
      }
      for (const [call, reason] of automaticNavigations(program, this.actionLookup())) {
        if (getActionScopeRoot(call) !== library) continue;
        const entry = reruns.get(call) ?? { reason, importers: [] };
        entry.importers.push(importer);
        reruns.set(call, entry);
      }
    }

    for (const { reference, name, importers, routes } of unknown.values()) {
      this.reportUnknownRoute(
        reference,
        unknownRouteMessage(name, [...routes].sort(), {
          constant: reference.constant,
          importers: importers.sort(),
        }),
        accept
      );
    }
    for (const [call, { reason, importers }] of reruns) {
      this.reportRerun(call, navigationRerunsMessage(reason, importers.sort()), accept);
    }
  }

  /** Resolves a call as the compiler does, in the scope of the document it is in. */
  private actionLookup(): ActionLookup {
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    return (name, context) => scope.findCallableAction(name, context);
  }

  private reportRerun(call: OperationCall, message: string, accept: ValidationAcceptor): void {
    accept('warning', message, { node: call, code: diagnosticCode('route-navigation-reruns') });
  }

  private reportUnknownRoute(
    reference: RouteReference,
    message: string,
    accept: ValidationAcceptor
  ): void {
    accept('error', message, {
      node: reference.node,
      property: reference.property as Properties<AstNode>,
      code: diagnosticCode('route-unknown'),
    });
  }

  /** FR-021: a name used by an earlier route, on the later one's name. */
  private checkDuplicateNames(
    routes: readonly RouteDeclaration[],
    accept: ValidationAcceptor
  ): void {
    const named = routes.filter(route => route.name !== undefined);
    const first = new Map<string, Timeline>();
    for (const route of named) {
      if (!first.has(route.name)) first.set(route.name, route.$container);
    }
    this.reportDuplicatesByName(
      named,
      route =>
        `Route name '${route.name}' is already used by a route on timeline "${first.get(route.name)?.name}": route names must be unique in a program`,
      diagnosticCode('route-name-duplicate'),
      accept
    );
  }

  private reportOutOfRange(
    route: RouteDeclaration,
    message: string,
    accept: ValidationAcceptor
  ): void {
    accept('error', message, {
      node: route,
      property: 'time',
      code: diagnosticCode('route-time-out-of-range'),
    });
  }

  /** FR-037: the first route of the program is the home route; it belongs at 0s on the first timeline. */
  private checkHomeRoute(
    program: Program,
    home: RouteDeclaration,
    position: number | undefined,
    accept: ValidationAcceptor
  ): void {
    if (position === undefined) return;
    const firstTimeline = getTimelines(program)[0];
    if (home.$container === firstTimeline && position === 0) return;
    accept(
      'warning',
      `Route '${home.name}' is the home route (the first route of the program): with routeHistory, an unknown #/ name in the URL, and Back to an entry without a hash, open it. Declare a route at 0s on the first timeline ("${firstTimeline.name}") first, so the home route is where the presentation starts`,
      { node: home, property: 'time', code: diagnosticCode('route-home-not-at-start') }
    );
  }
}
