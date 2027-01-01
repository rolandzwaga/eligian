/**
 * Quick fix *Move to init* (spec 060 phase 2, FR-025 as amended by A-1) on
 * `canvas-controller-in-timeline`: moves `addController("CanvasController", …)`
 * out of a timeline event into the program's `init` start list, preceded by a
 * `selectElement` of the selection in force at the call. Offered only when
 * the call moves verbatim: not inside `for` / `if`, and its arguments and
 * selector are literals or program-level constants.
 */
import {
  type AstNode,
  AstUtils,
  CstUtils,
  GrammarUtils,
  type LangiumDocument,
  type TextDocument,
} from 'langium';
import {
  type CodeAction,
  CodeActionKind,
  type Diagnostic,
  type TextEdit,
} from 'vscode-languageserver-protocol';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import type { EventSpan } from '../compiler/transformers/time-schedule.js';
import {
  type Expression,
  isArrayLiteral,
  isBinaryExpression,
  isBooleanLiteral,
  isForStatement,
  isIfStatement,
  isInlineEndableAction,
  isNullLiteral,
  isNumberLiteral,
  isObjectLiteral,
  isObjectProperty,
  isOperationCall,
  isProgram,
  isSequenceBlock,
  isSequenceItem,
  isStaggerBlock,
  isStringLiteral,
  isTimedEvent,
  isTimeline,
  isTimelineEvent,
  isTimeValue,
  isUnaryExpression,
  isVariableDeclaration,
  isVariableReference,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type Program,
  type Timeline,
  type TimelineEvent,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { operationListOwner } from '../utils/operation-list-owner.js';
import { operationListInfo, operationListOf } from '../utils/operation-lists.js';
import { getInitBlocks, getTimelines } from '../utils/program-helpers.js';
import { containsRelativeTime, isOpenEvent } from '../utils/time-constants.js';
import { isCanvasControllerInTimelineEvent } from '../validators/operation-call/canvas-placement-validator.js';
import { type Selection, selectionAt } from './selection.js';

const CODE = 'canvas-controller-in-timeline';
const TITLE = 'Move to init';
const INDENT = '  ';

export interface MoveToInitFix {
  readonly title: 'Move to init';
  readonly edits: readonly TextEdit[];
}

type TimelineMoment = Timeline['marks' | 'routes' | 'notes'][number];

interface ListOwner {
  readonly owner: AstNode;
  readonly property: string;
}

/** Literals, object / array literals, operators and program-level constants only. */
function isMovableExpression(expression: Expression): boolean {
  return AstUtils.streamAst(expression).every(
    node =>
      isStringLiteral(node) ||
      isNumberLiteral(node) ||
      isBooleanLiteral(node) ||
      isNullLiteral(node) ||
      isTimeValue(node) ||
      isObjectLiteral(node) ||
      isObjectProperty(node) ||
      isArrayLiteral(node) ||
      isBinaryExpression(node) ||
      isUnaryExpression(node) ||
      (isVariableReference(node) &&
        isVariableDeclaration(node.variable.ref) &&
        isProgram(node.variable.ref.$container))
  );
}

/** Whether a `for` or `if` stands between `call` and its list owner. */
function insideControlFlow(call: OperationCall, at: ListOwner): boolean {
  for (
    let node: AstNode | undefined = call.$container;
    node && node !== at.owner;
    node = node.$container
  ) {
    if (isForStatement(node) || isIfStatement(node)) return true;
  }
  return false;
}

/** The event (or sequence item, stagger block) owning `at`; for prelude / postlude, the sequence block. */
const eventOf = (at: ListOwner): AstNode =>
  isInlineEndableAction(at.owner) && at.owner.$container ? at.owner.$container : at.owner;

/** The statements of the event (item, block clause) owning `at`, both lists. */
function eventStatements(at: ListOwner): AstNode[] {
  const event = eventOf(at);
  if (isTimedEvent(event)) {
    return isInlineEndableAction(event.action)
      ? [...event.action.startOperations, ...event.action.endOperations]
      : [event.action];
  }
  if (isSequenceBlock(event)) return [...event.prelude, ...event.postlude];
  const start = operationListOf(event, 'startOps') ?? [];
  const end = operationListOf(event, 'endOps') ?? [];
  return [...start, ...end];
}

/** The nodes A-1 / FR-025 steps 1, 1a and 4 delete. */
function deletions(
  call: OperationCall,
  at: ListOwner,
  selection: Selection | undefined
): AstNode[] {
  const removed: AstNode[] = [];
  // Step 1 / 1a: the call, or the `with` it emptied
  const around = selection?.node;
  if (isWithStatement(around)) {
    removed.push(around.body.length === 1 ? around : call);
  } else {
    removed.push(call);
  }
  const list = operationListOf(at.owner, at.property);
  // Step 1a: the supplying selectElement, when the call is the only statement after it
  if (selection?.source === 'own-list' && selection.node && list) {
    const index = list.indexOf(selection.node as OperationStatement);
    if (index >= 0 && index === list.length - 2 && list[list.length - 1] === call) {
      removed.push(selection.node);
    }
  }
  // Step 4: the sibling end list's single removeControllerFromElement("CanvasController")
  // Only the end list of a start list may hold the `removeControllerFromElement`
  const info = operationListInfo(at.owner, at.property);
  const siblingProperty = info?.isEnd ? undefined : info?.pair;
  const sibling = siblingProperty ? operationListOf(at.owner, siblingProperty) : undefined;
  if (sibling) {
    const removes = sibling
      .flatMap(statement => [statement, ...AstUtils.streamAllContents(statement)])
      .filter(isOperationCall)
      .filter(
        c =>
          getOperationCallName(c) === 'removeControllerFromElement' &&
          isStringLiteral(c.args[0]) &&
          c.args[0].value === 'CanvasController'
      );
    if (removes.length === 1) {
      const remove = removes[0];
      removed.push(remove);
      const container = operationListOf(remove.$container, remove.$containerProperty ?? '');
      const index = container ? container.indexOf(remove) : -1;
      const previous = container && index > 0 ? container[index - 1] : undefined;
      if (
        container &&
        index === container.length - 1 &&
        isOperationCall(previous) &&
        getOperationCallName(previous) === 'selectElement' &&
        isStringLiteral(previous.args[0])
      ) {
        removed.push(previous);
      }
    }
  }
  return removed;
}

interface Span {
  start: number;
  end: number;
}

/** A node's deletion: its whole lines when it stands alone on them, else the node and one adjacent space. */
function deletionSpan(text: string, start: number, end: number): Span {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const newline = text.indexOf('\n', end);
  const lineEnd = newline < 0 ? text.length : newline;
  if (text.slice(lineStart, start).trim() === '' && text.slice(end, lineEnd).trim() === '') {
    return { start: lineStart, end: newline < 0 ? text.length : newline + 1 };
  }
  if (text[end] === ' ') return { start, end: end + 1 };
  if (text[start - 1] === ' ') return { start: start - 1, end };
  return { start, end };
}

const nodeSpan = (text: string, node: AstNode): Span | undefined =>
  node.$cstNode ? deletionSpan(text, node.$cstNode.offset, node.$cstNode.end) : undefined;

/** Whether a later time in `timeline` counts from the event (or mark, route, note) before it. */
function countsFromPrevious(node: TimelineEvent | TimelineMoment): boolean {
  if (isSequenceBlock(node)) return true;
  if (isStaggerBlock(node)) return !node.anchor || containsRelativeTime(node.anchor);
  if (!isTimedEvent(node)) return containsRelativeTime(node.time);
  return containsRelativeTime(node.timeRange.start) || containsRelativeTime(node.timeRange.end);
}

/**
 * Whether another time changes when `event` goes: it has a label, something later counts from it, or
 * it is what makes the timeline this long.
 */
function isCountedOn(event: AstNode): boolean {
  if (isSequenceItem(event)) return true;
  const timeline = event.$container;
  if (!isTimeline(timeline) || !isTimelineEvent(event)) return true;
  if (isTimedEvent(event) && event.name) return true;
  if (isOpenEvent(event)) return false;
  const offset = event.$cstNode?.offset ?? 0;
  const later = [
    ...timeline.events,
    ...timeline.marks,
    ...timeline.routes,
    ...timeline.notes,
  ].filter(node => (node.$cstNode?.offset ?? 0) > offset);
  if (later.some(countsFromPrevious)) return true;
  if (timeline.duration) return false;
  const { events } = resolveTimelineTimes(timeline);
  const ends = (spans: readonly EventSpan[] = []) => spans.map(({ end }) => end ?? 0);
  const others = timeline.events.filter(other => other !== event);
  return (
    !events.has(event) ||
    Math.max(...ends(events.get(event))) >
      Math.max(0, ...others.flatMap(other => ends(events.get(other))))
  );
}

/**
 * The spans to delete: the whole event when nothing is left in it and no other time counts on it,
 * else the nodes themselves.
 */
function deletionSpans(text: string, at: ListOwner, removed: readonly AstNode[]): Span[] {
  const left = eventStatements(at).filter(statement => !removed.includes(statement));
  const event = eventOf(at);
  if (left.length === 0) {
    if (isSequenceBlock(event) && event.items.length > 0) {
      // The `each [ … ] (then [ … ])?` clause goes, the block and its items stay
      const each = GrammarUtils.findNodeForKeyword(event.$cstNode, 'each');
      const brace = GrammarUtils.findNodeForKeyword(event.$cstNode, '{');
      if (each && brace) return [{ start: each.offset, end: brace.offset }];
    }
    const span = isCountedOn(event) ? undefined : nodeSpan(text, event);
    if (span) return [span];
  }
  return removed.flatMap(node => {
    const span = nodeSpan(text, node);
    return span ? [span] : [];
  });
}

/** Sorted, with touching or overlapping spans merged, so the edits are disjoint. */
function merge(spans: readonly Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

/** `node`'s source text, its continuation lines re-indented to `indent`. */
function reindented(text: string, node: AstNode, indent: string): string {
  const cst = node.$cstNode;
  if (!cst) return '';
  const lineStart = text.lastIndexOf('\n', cst.offset - 1) + 1;
  const base = /^[ \t]*/.exec(text.slice(lineStart, cst.offset))?.[0] ?? '';
  return cst.text
    .split('\n')
    .map((line, index) => {
      if (index === 0) return line;
      return `${indent}${line.startsWith(base) ? line.slice(base.length) : line.trimStart()}`;
    })
    .join('\n');
}

/** The insertion of the moved statements into the `init` start list, or of a new `init` block. */
function insertion(
  document: TextDocument,
  program: Program,
  lines: readonly string[]
): TextEdit | undefined {
  const text = document.getText();
  const init = getInitBlocks(program)[0];
  if (init?.$cstNode) {
    const open = GrammarUtils.findNodeForKeyword(init.$cstNode, '[', 0);
    const close = GrammarUtils.findNodeForKeyword(init.$cstNode, ']', 0);
    if (!open || !close) return undefined;
    // Before the closing bracket, on lines of its own; what is there stays as it is
    const last = text.slice(0, close.offset).trimEnd().length;
    return {
      range: { start: document.positionAt(last), end: close.range.start },
      newText: `\n${lines.map(line => `${INDENT}${line}\n`).join('')}`,
    };
  }
  const timeline = getTimelines(program)[0];
  if (!timeline?.$cstNode) return undefined;
  // A comment directly above the timeline belongs to it (format-rules.ts formatTopLevel)
  let first = timeline.$cstNode;
  for (
    let previous = CstUtils.getPreviousNode(first, true);
    previous?.hidden === true && /^\/[/*]/.test(previous.text);
    previous = CstUtils.getPreviousNode(previous, true)
  ) {
    first = previous;
  }
  const lineStart = text.lastIndexOf('\n', first.offset - 1) + 1;
  const at = document.positionAt(lineStart);
  return {
    range: { start: at, end: at },
    newText: `init [\n${lines.map(line => `${INDENT}${line}`).join('\n')}\n]\n\n`,
  };
}

/** The edits for one `canvas-controller-in-timeline` diagnostic; undefined when the call is not movable. */
export function moveToInitFix(
  document: LangiumDocument,
  diagnostic: Diagnostic
): MoveToInitFix | undefined {
  const code = diagnostic.code ?? (diagnostic.data as { code?: unknown } | undefined)?.code;
  if (code !== CODE) return undefined;
  const program = document.parseResult.value;
  const root = program.$cstNode;
  if (!root || !isProgram(program)) return undefined;
  const leaf = CstUtils.findLeafNodeAtOffset(
    root,
    document.textDocument.offsetAt(diagnostic.range.start)
  );
  const call = leaf ? AstUtils.getContainerOfType(leaf.astNode, isOperationCall) : undefined;
  if (!call?.$cstNode || getOperationCallName(call) !== 'addController') return undefined;
  if (!isCanvasControllerInTimelineEvent(call)) return undefined;
  const at = operationListOwner(call);
  if (!at || insideControlFlow(call, at)) return undefined;

  const selection = selectionAt(call);
  if (!call.args.every(isMovableExpression)) return undefined;
  if (selection?.selector && !isMovableExpression(selection.selector)) return undefined;

  const text = document.textDocument.getText();
  const removed = deletions(call, at, selection);
  const edits: TextEdit[] = merge(deletionSpans(text, at, removed)).map(span => ({
    range: {
      start: document.textDocument.positionAt(span.start),
      end: document.textDocument.positionAt(span.end),
    },
    newText: '',
  }));
  const insert = insertion(document.textDocument, program, [
    `selectElement(${selection?.text ?? '""'})`,
    reindented(text, call, INDENT),
  ]);
  if (!insert) return undefined;
  return { title: TITLE, edits: [insert, ...edits] };
}

export function moveToInitCodeActions(
  document: LangiumDocument,
  diagnostics: readonly Diagnostic[]
): CodeAction[] {
  return diagnostics.flatMap(diagnostic => {
    const fix = moveToInitFix(document, diagnostic);
    if (!fix) return [];
    return [
      {
        title: fix.title,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        isPreferred: true,
        edit: { changes: { [document.uri.toString()]: [...fix.edits] } },
      },
    ];
  });
}
