import type { ValidationAcceptor } from 'langium';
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
import type { EligianServices } from '../eligian-module.js';
import type { Program, RouteDeclaration, Timeline } from '../generated/ast.js';
import { getTimelines } from '../utils/program-helpers.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import type { LabelParameterValidator } from './operation-call/label-parameter-validator.js';

/** Eligius' route name rule: the name stands in a URL hash (`#/<name>`) unencoded. */
const ROUTE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;

/**
 * Validates route declarations (spec 061: `route "<name>" at <time>` in a
 * timeline body).
 *
 * - Per route: the name is a valid Eligius route name (FR-020), a `label key`
 *   is a key of the imported locales (FR-024).
 * - Per program (each timeline with routes resolved once): an unknown time
 *   (FR-010), a time outside the timeline (FR-022), a name used before
 *   (FR-021), a position another route of the same timeline uri has (FR-023)
 *   and a home route that is not where the presentation starts (FR-037). A
 *   route whose time does not resolve gets only the unknown-time diagnostic,
 *   or none when an existing check reports a node of its time (FR-026).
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
      `Route '${home.name}' is the home route (the first route of the program): with routeHistory an empty or unknown #/ hash opens it. Declare a route at 0s on the first timeline ("${firstTimeline.name}") first, so the home route is where the presentation starts`,
      { node: home, property: 'time', code: diagnosticCode('route-home-not-at-start') }
    );
  }
}
