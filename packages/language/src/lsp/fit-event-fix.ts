/**
 * Quick fixes for a step that goes on after its event (spec 071): a longer event, or a shorter time.
 * In a `tween` `500` becomes `500ms`: it counts in seconds, and most other operations do not.
 */
import type { LangiumDocument } from 'langium';
import {
  type CodeAction,
  CodeActionKind,
  type Diagnostic,
  type TextEdit,
} from 'vscode-languageserver';
import { formatSeconds } from '../compiler/transformers/time-schedule.js';
import { isExpression, isProgram, type Program, type Timeline } from '../generated/ast.js';
import { type LongEvent, neededSeconds, roomFor, stepsTooLong } from '../typing/durations.js';
import { getTimelines } from '../utils/program-helpers.js';
import { timelineEdit, timeText } from './timeline-edit.js';
import { timelineItems } from './timeline-gantt.js';

interface Fix {
  readonly title: string;
  readonly edits: TextEdit[];
}

/** The same edit as when the end of its bar is dragged in the timeline view */
function longerEvent(program: Program, timeline: Timeline, { event }: LongEvent): readonly Fix[] {
  const id = timelineItems(timeline).bars.findIndex(({ node }) => node === event);
  const bar = timelineItems(timeline).bars[id];
  if (!bar) return [];
  const needed = neededSeconds(timeline, event);
  const edits = timelineEdit(
    program,
    { timeline: getTimelines(program).indexOf(timeline), kind: 'bar', id, drag: 'end' },
    needed - (bar.end - bar.start)
  );
  return edits && edits.length > 0
    ? [{ title: `Make the event ${formatSeconds(needed)} long`, edits }]
    : [];
}

/** Nothing counts in more detail than this */
const wholeMilliseconds = (seconds: number): number => Math.floor(seconds * 1000 + 1e-6) / 1000;

/** What can be written in the place of a number or a time that is too long */
function shorterTimes(timeline: Timeline, { node }: LongEvent): readonly Fix[] {
  const written = /^(\d*\.?\d+)(ms|s|m|h)?$/.exec(node.$cstNode?.text ?? '');
  const room = isExpression(node) ? roomFor(timeline, node) : undefined;
  if (!written || !room || !node.$cstNode) return [];
  const { range } = node.$cstNode;
  const [, number, unit] = written;
  const seconds = wholeMilliseconds(room.seconds);
  const change = (newText: string): Fix => ({
    title: `Change to ${newText}`,
    edits: [{ range, newText }],
  });
  const isMeantAsMilliseconds =
    unit === undefined &&
    room.unit === 'seconds' &&
    Number(number) >= 10 &&
    Number(number) / 1000 <= seconds;
  const longest = unit
    ? timeText(seconds, unit)
    : `${room.unit === 'seconds' ? seconds : Math.round(seconds * 1000)}`;
  return [
    ...(isMeantAsMilliseconds ? [change(`${number}ms`)] : []),
    ...(seconds > 0 ? [change(longest)] : []),
  ];
}

/** The finding is looked up again: the text can be newer than the diagnostic */
export function fitEventCodeActions(
  document: LangiumDocument,
  diagnostics: readonly Diagnostic[]
): CodeAction[] {
  const program = document.parseResult.value;
  const long = diagnostics.filter(({ code, data }) => (data?.code ?? code) === 'longer-than-event');
  if (long.length === 0 || !isProgram(program)) return [];
  const found = getTimelines(program).flatMap(timeline =>
    stepsTooLong(timeline).map(step => ({ timeline, step }))
  );
  return long.flatMap(diagnostic => {
    const { start } = diagnostic.range;
    const at = found.find(({ step }) => {
      const range = step.node.$cstNode?.range;
      return range?.start.line === start.line && range.start.character === start.character;
    });
    if (!at) return [];
    const shorter = shorterTimes(at.timeline, at.step);
    const fixes = [...shorter, ...longerEvent(program, at.timeline, at.step)];
    return fixes.map(
      ({ title, edits }, index): CodeAction => ({
        title,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        // Of a longer event and a shorter time neither is the better one
        ...(index === 0 && title.endsWith('ms') && shorter.length > 1 && { isPreferred: true }),
        edit: { changes: { [document.uri.toString()]: edits } },
      })
    );
  });
}
