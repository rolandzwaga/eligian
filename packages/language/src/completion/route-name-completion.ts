/**
 * Route-name completion (spec 061 phase 2, FR-013): the routes of the program
 * after `navigate to route` (with or without the opening quote typed) and in
 * the first argument of `navigateToRoute(…)`, in program order, replacing the
 * default list.
 */
import type { LangiumDocument } from 'langium';
import { type CompletionItem, CompletionItemKind, type Range } from 'vscode-languageserver';
import { resolveRouteTime } from '../compiler/transformers/route-times.js';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import { formatSeconds } from '../compiler/transformers/time-schedule.js';
import { isProgram, type Program } from '../generated/ast.js';
import { findActiveCall } from '../lsp/eligian-signature-help-provider.js';
import { stringTokenRange } from '../lsp/timeline-symbols.js';
import { argumentTextKind } from '../typing/parameter-uses.js';
import { getTimelines } from '../utils/program-helpers.js';
import { endsInOpenString } from '../utils/string-utils.js';

/** The route names at the cursor; undefined elsewhere, in a library and when the program has no route. */
export function routeNameCompletions(
  document: LangiumDocument,
  offset: number
): CompletionItem[] | undefined {
  const program = document.parseResult.value;
  if (!isProgram(program)) return undefined;
  const range = verbNameRange(document, offset) ?? callNameRange(document, offset);
  if (!range) return undefined;
  const items = routeItems(program, range);
  return items.length > 0 ? items : undefined;
}

/** What a name replaces after `navigate to route`. */
function verbNameRange(document: LangiumDocument, offset: number): Range | undefined {
  const text = document.textDocument.getText();
  const before = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset);
  const match = /\bnavigate\s+to\s+route\s+(?:"([^"]*))?$/.exec(before);
  return match ? stringTokenRange(document, offset, match[1]) : undefined;
}

/**
 * What a name replaces in the first argument of `navigateToRoute(…)`, or in an argument that an
 * action gives to it: the
 * string the cursor is in, or the bare word typed so far. Any other expression
 * there (`@constant`) keeps the default list.
 */
function callNameRange(document: LangiumDocument, offset: number): Range | undefined {
  const active = findActiveCall(document, offset);
  if (!active || argumentTextKind(active.call, active.activeParameter) !== 'route')
    return undefined;

  const argument = document.textDocument.getText().slice(active.argumentStart, offset);
  if (endsInOpenString(argument)) {
    const open = /(["'])((?:(?!\1).)*)$/.exec(argument);
    return open ? stringTokenRange(document, offset, open[2], open[1]) : undefined;
  }
  const word = /^\s*([\w-]*)$/.exec(argument);
  if (!word) return undefined;
  return {
    start: document.textDocument.positionAt(offset - word[1].length),
    end: document.textDocument.positionAt(offset),
  };
}

/** One item per route, in the order of `programRoutes`, each timeline's times resolved once. */
function routeItems(program: Program, range: Range): CompletionItem[] {
  return getTimelines(program)
    .filter(timeline => timeline.routes.length > 0)
    .flatMap(timeline => {
      const resolved = resolveTimelineTimes(timeline);
      return timeline.routes
        .filter(route => route.name !== undefined)
        .map(route => {
          const position = resolveRouteTime(route, resolved);
          const at = position === undefined ? 'position unknown' : formatSeconds(position);
          return { name: route.name, detail: `${timeline.name} · ${at}` };
        });
    })
    .map(({ name, detail }, index) => ({
      label: name,
      kind: CompletionItemKind.Reference,
      detail,
      sortText: `0_${String(index).padStart(3, '0')}`,
      filterText: `"${name}"`,
      textEdit: { range, newText: `"${name}"` },
    }));
}
