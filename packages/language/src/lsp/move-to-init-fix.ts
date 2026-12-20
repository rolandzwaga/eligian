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
import {
  type Expression,
  InlineEndableAction,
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
  isStringLiteral,
  isTimedEvent,
  isTimeValue,
  isUnaryExpression,
  isVariableDeclaration,
  isVariableReference,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type Program,
  SequenceBlock,
  SequenceItem,
  StaggerBlock,
  type WithStatement,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { operationListOwner } from '../utils/operation-list-owner.js';
import { getInitBlocks, getTimelines } from '../utils/program-helpers.js';
import { isCanvasControllerInTimelineEvent } from '../validators/operation-call/canvas-placement-validator.js';

const CODE = 'canvas-controller-in-timeline';
const TITLE = 'Move to init';
const INDENT = '  ';

export interface MoveToInitFix {
  readonly title: 'Move to init';
  readonly edits: readonly TextEdit[];
}

type SelectionSource = 'with' | 'own-list' | 'sibling' | 'target' | 'none';

interface Selection {
  /** Source text to insert: `"#stage"`, a constant reference, or `""` for 'none' */
  readonly text: string;
  readonly source: SelectionSource;
  /** The WithStatement, or the supplying selectElement call */
  readonly node?: AstNode;
}

interface ListOwner {
  readonly owner: AstNode;
  readonly property: string;
}

/** The start list ↔ end list pairs of the timeline-event owners (`<$type>.<property>`). */
const SIBLING_LIST: ReadonlyMap<string, string> = new Map([
  [
    `${InlineEndableAction.$type}.${InlineEndableAction.startOperations}`,
    InlineEndableAction.endOperations,
  ],
  [
    `${InlineEndableAction.$type}.${InlineEndableAction.endOperations}`,
    InlineEndableAction.startOperations,
  ],
  [`${SequenceItem.$type}.${SequenceItem.startOps}`, SequenceItem.endOps],
  [`${SequenceItem.$type}.${SequenceItem.endOps}`, SequenceItem.startOps],
  [`${StaggerBlock.$type}.${StaggerBlock.startOps}`, StaggerBlock.endOps],
  [`${StaggerBlock.$type}.${StaggerBlock.endOps}`, StaggerBlock.startOps],
  [`${SequenceBlock.$type}.${SequenceBlock.prelude}`, SequenceBlock.postlude],
  [`${SequenceBlock.$type}.${SequenceBlock.postlude}`, SequenceBlock.prelude],
]);

/** The start-side lists, whose sibling end list may hold a `removeControllerFromElement`. */
const START_LISTS: ReadonlySet<string> = new Set([
  `${InlineEndableAction.$type}.${InlineEndableAction.startOperations}`,
  `${SequenceItem.$type}.${SequenceItem.startOps}`,
  `${StaggerBlock.$type}.${StaggerBlock.startOps}`,
  `${SequenceBlock.$type}.${SequenceBlock.prelude}`,
]);

const listOf = (owner: AstNode, property: string): OperationStatement[] | undefined => {
  const value = (owner as unknown as Record<string, unknown>)[property];
  return Array.isArray(value) ? (value as OperationStatement[]) : undefined;
};

/** The `selectElement` calls with a string literal selector in `statements`, nested ones included. */
function selectElementLiterals(statements: readonly OperationStatement[]): OperationCall[] {
  return statements
    .flatMap(statement => [statement, ...AstUtils.streamAllContents(statement)])
    .filter(isOperationCall)
    .filter(
      call => getOperationCallName(call) === 'selectElement' && isStringLiteral(call.args[0])
    );
}

const selectorText = (call: OperationCall): string => {
  const arg = call.args[0];
  return isStringLiteral(arg) ? JSON.stringify(arg.value) : '""';
};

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

/** The nearest enclosing `with` between `call` and its list owner, if any. */
function enclosingWith(call: OperationCall, at: ListOwner): WithStatement | undefined {
  for (
    let node: AstNode | undefined = call.$container;
    node && node !== at.owner;
    node = node.$container
  ) {
    if (isWithStatement(node)) return node;
  }
  return undefined;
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

/** The statement of `owner`'s list that holds `node` (the node itself, or an enclosing statement). */
function statementIn(list: readonly OperationStatement[], node: AstNode): AstNode | undefined {
  for (let current: AstNode | undefined = node; current; current = current.$container) {
    if ((list as readonly AstNode[]).includes(current)) return current;
  }
  return undefined;
}

/** The event (or sequence item, stagger block) owning `at`; for prelude / postlude, the sequence block. */
const eventOf = (at: ListOwner): AstNode =>
  isInlineEndableAction(at.owner) && at.owner.$container ? at.owner.$container : at.owner;

/** The selection in force at `call`, nearest first (FR-025 step 3 as amended by A-1). */
function selectionAt(call: OperationCall, at: ListOwner): Selection {
  const withStatement = enclosingWith(call, at);
  if (withStatement) {
    return {
      text: withStatement.selector.$cstNode?.text ?? '""',
      source: 'with',
      node: withStatement,
    };
  }
  const list = listOf(at.owner, at.property);
  if (list) {
    const top = statementIn(list, call);
    const before = selectElementLiterals(
      list.slice(0, top ? list.indexOf(top as OperationStatement) : 0)
    );
    const own = before[before.length - 1];
    if (own) return { text: selectorText(own), source: 'own-list', node: own };
    const siblingProperty = SIBLING_LIST.get(`${at.owner.$type}.${at.property}`);
    const sibling = siblingProperty ? listOf(at.owner, siblingProperty) : undefined;
    const literals = sibling ? selectElementLiterals(sibling) : [];
    const last = literals[literals.length - 1];
    if (last) return { text: selectorText(last), source: 'sibling', node: last };
  }
  const event = eventOf(at);
  if (isTimedEvent(event) && event.target !== undefined) {
    return { text: JSON.stringify(event.target), source: 'target' };
  }
  return { text: '""', source: 'none' };
}

/** The statements of the event (item, block clause) owning `at`, both lists. */
function eventStatements(at: ListOwner): AstNode[] {
  const event = eventOf(at);
  if (isTimedEvent(event)) {
    return isInlineEndableAction(event.action)
      ? [...event.action.startOperations, ...event.action.endOperations]
      : [event.action];
  }
  if (isSequenceBlock(event)) return [...event.prelude, ...event.postlude];
  const start = listOf(event, 'startOps') ?? [];
  const end = listOf(event, 'endOps') ?? [];
  return [...start, ...end];
}

/** The nodes A-1 / FR-025 steps 1, 1a and 4 delete. */
function deletions(call: OperationCall, at: ListOwner, selection: Selection): AstNode[] {
  const removed: AstNode[] = [];
  // Step 1 / 1a: the call, or the `with` it emptied
  if (selection.source === 'with' && isWithStatement(selection.node)) {
    removed.push(selection.node.body.length === 1 ? selection.node : call);
  } else {
    removed.push(call);
  }
  const list = listOf(at.owner, at.property);
  // Step 1a: the supplying selectElement, when the call is the only statement after it
  if (selection.source === 'own-list' && selection.node && list) {
    const index = list.indexOf(selection.node as OperationStatement);
    if (index >= 0 && index === list.length - 2 && list[list.length - 1] === call) {
      removed.push(selection.node);
    }
  }
  // Step 4: the sibling end list's single removeControllerFromElement("CanvasController")
  const key = `${at.owner.$type}.${at.property}`;
  const siblingProperty = START_LISTS.has(key) ? SIBLING_LIST.get(key) : undefined;
  const sibling = siblingProperty ? listOf(at.owner, siblingProperty) : undefined;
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
      const container = listOf(remove.$container, remove.$containerProperty ?? '');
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

/** The spans to delete: the whole event when nothing is left in it, else the nodes themselves. */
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
    const span = nodeSpan(text, event);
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
    const multiLine = open.range.start.line !== close.range.start.line;
    const closeLineStart = text.lastIndexOf('\n', close.offset - 1) + 1;
    if (multiLine && text.slice(closeLineStart, close.offset).trim() === '') {
      const at = document.positionAt(closeLineStart);
      return {
        range: { start: at, end: at },
        newText: lines.map(line => `${INDENT}${line}\n`).join(''),
      };
    }
    const existing = init.startOperations.map(statement => reindented(text, statement, INDENT));
    return {
      range: { start: open.range.start, end: close.range.end },
      newText: `[\n${[...existing, ...lines].map(line => `${INDENT}${line}`).join('\n')}\n]`,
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

  const selection = selectionAt(call, at);
  if (!call.args.every(isMovableExpression)) return undefined;
  if (isWithStatement(selection.node) && !isMovableExpression(selection.node.selector)) {
    return undefined;
  }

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
    `selectElement(${selection.text})`,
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
