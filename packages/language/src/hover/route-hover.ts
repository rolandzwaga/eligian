/**
 * Hover on a route declaration (spec 061 phase 1, FR-030): its resolved
 * position, timeline, URL hash and menu option, and whether it is the home
 * route (the first route of the program). Also the hover on the suffix `play`
 * of `navigate to route "<name>" play` (phase 4, FR-040).
 */
import type { Hover } from 'vscode-languageserver';
import { programRoutes, resolveRouteTime } from '../compiler/transformers/route-times.js';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import { formatSeconds } from '../compiler/transformers/time-schedule.js';
import type {
  MarkDeclaration,
  NoteDeclaration,
  Program,
  RouteDeclaration,
} from '../generated/ast.js';
import { createMarkdownHover } from '../utils/hover-utils.js';

/** The menu text: the label, the locale key, not in the menu, or (Eligius' default) the name. */
function menuText(route: RouteDeclaration): string {
  if (route.unlisted) return 'not in the menu';
  if (route.translationKey !== undefined) return `key \`${route.translationKey}\``;
  return route.label ?? route.name;
}

export function buildRouteHover(route: RouteDeclaration, program: Program): Hover {
  const position = resolveRouteTime(route);
  const lines = [
    `### Route "${route.name}"`,
    '',
    `- **Position:** ${position !== undefined ? formatSeconds(position) : 'not known at compile time'}`,
    `- **Timeline:** "${route.$container.name}"`,
    `- **URL:** \`#/${route.name}\``,
    `- **Menu:** ${menuText(route)}`,
  ];
  if (programRoutes(program)[0] === route) {
    lines.push('- **Home route** (the first route of the program)');
  }
  return createMarkdownHover(lines.join('\n'));
}

/** Hover on a mark (`mark vscode at 39s`) and on its name in a time. */
export function buildMarkHover(mark: MarkDeclaration): Hover {
  const time = resolveTimelineTimes(mark.$container).marks.get(mark);
  return createMarkdownHover(
    [
      `### Mark ${mark.name}`,
      '',
      `- **Time:** ${time !== undefined ? formatSeconds(time) : 'not known at compile time'}`,
      `- **Timeline:** "${mark.$container.name}"`,
    ].join('\n')
  );
}

/** Hover on `note "Ask who has used it" at 39s`. */
export function buildNoteHover(note: NoteDeclaration): Hover {
  const time = resolveRouteTime(note);
  return createMarkdownHover(
    [
      '### Note for the speaker',
      '',
      `- **Time:** ${time !== undefined ? formatSeconds(time) : 'not known at compile time'}`,
      `- **Timeline:** "${note.$container.name}"`,
      '',
      'The speaker view shows it from this time to the next note. The audience never gets it.',
    ].join('\n')
  );
}

export function buildRoutePlayHover(): Hover {
  return createMarkdownHover(
    [
      '### play',
      '',
      'Plays from the route, whatever the play state is.',
      '',
      'Without `play` the play state is kept: a stopped or ended presentation stays stopped ' +
        'at the route.',
    ].join('\n')
  );
}
