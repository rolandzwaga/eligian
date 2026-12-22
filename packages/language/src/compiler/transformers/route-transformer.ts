/**
 * Route transformer (spec 061 phase 1, FR-011-FR-015): every
 * `route "<name>" at <time>` of the program becomes an Eligius position route
 * in `config.routes`, in program order. A route whose time is not known at
 * compile time fails the transform (FR-010), with the validator's message.
 */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type { Timeline } from '../../generated/ast.js';
import type { RouteIR } from '../types/eligius-ir.js';
import { timelineUri } from './navigate-operations.js';
import { resolveRouteTime, routeTimeUnknownMessage } from './route-times.js';
import { getSourceLocation } from './source-location.js';
import { resolveTimelineTimes } from './time-resolver.js';

/** The routes of the timelines, in the order given then source order (FR-013). */
export const transformRoutes = (
  timelines: readonly Timeline[]
): Effect.Effect<readonly RouteIR[], TransformError> =>
  Effect.gen(function* () {
    const routes: RouteIR[] = [];
    for (const timeline of timelines) {
      if (timeline.routes.length === 0) continue;
      const resolved = resolveTimelineTimes(timeline);
      const uri = timelineUri(timeline);
      for (const route of timeline.routes) {
        const position = resolveRouteTime(route, resolved);
        if (position === undefined) {
          return yield* Effect.fail({
            _tag: 'TransformError' as const,
            kind: 'InvalidExpression' as const,
            message: routeTimeUnknownMessage(route.name),
            location: getSourceLocation(route.time ?? route),
          });
        }
        routes.push({
          name: route.name,
          timelineUri: uri,
          position,
          ...(route.label !== undefined ? { label: route.label } : {}),
          ...(route.translationKey !== undefined ? { translationKey: route.translationKey } : {}),
          ...(route.unlisted ? { menu: false } : {}),
          sourceLocation: getSourceLocation(route),
        });
      }
    }
    return routes;
  });
