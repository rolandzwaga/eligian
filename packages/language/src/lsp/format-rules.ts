/**
 * Formatting rules for .eligian documents (audit feature idea #15), used by
 * EligianFormatter (Format Document in the editor) and by `eligian fmt`.
 *
 * The rules only change whitespace between tokens, so comments, JSDoc and the
 * AST are kept (the tests format every example and fixture and compare the
 * text without whitespace, and check that formatting twice changes nothing):
 *
 * - top-level statements one per line; existing blank lines are kept (at most
 *   one), and an action, event action, timeline, languages block or init block
 *   gets one blank line before it
 * - blocks `[ … ]` and `{ … }` written over several lines: one statement per
 *   line, indented 2 spaces, closing bracket on its own line; blocks written on
 *   one line stay on one line with single spaces (`[ selectElement("#a") ]`)
 * - `] [` between the start and end block of endable actions and events
 * - one space around binary operators, `=`, and after keywords and commas; no
 *   space inside `( )`, before `,` `:` `(`, around `..` and `.`, after `@`,
 *   `@@`, `$`, unary operators and the `+` of a relative time, and between a
 *   number and its time unit (`5 s` → `5s`)
 * - arrays and objects written over several lines get one element per line
 */
import { type AstNode, AstUtils, type CstNode, CstUtils, GrammarAST, GrammarUtils } from 'langium';
import { Formatting, type FormattingRegion, type NodeFormatter } from 'langium/lsp';
import {
  isArrayLiteral,
  isBinaryExpression,
  isBinaryTimeExpression,
  isEndableActionDefinition,
  isEventActionDefinition,
  isFieldsType,
  isInitBlock,
  isLanguagesBlock,
  isLibrary,
  isMessageCall,
  isMessageDeclaration,
  isObjectLiteral,
  isOperationCall,
  isProgram,
  isRegularActionDefinition,
  isRelativeTimeLiteral,
  isStaggerBlock,
  isTimeLiteral,
  isTimeline,
  isTimeRange,
  isTimeValue,
  isTypeAnnotation,
  isTypeField,
  isUnaryExpression,
} from '../generated/ast.js';
import { isOpenTimeRange } from '../utils/time-constants.js';

/** Keywords followed by one space wherever they appear (when something follows on the line). */
const SPACED_KEYWORDS = [
  'action',
  'as',
  'at',
  'captions',
  'channel',
  'choreography',
  'const',
  'controller',
  'duration',
  'each',
  'else',
  'endable',
  'event',
  'extensions',
  'for',
  'from',
  'function',
  'if',
  'import',
  'in',
  'kept',
  'key',
  'label',
  'languages',
  'layout',
  'library',
  'locales',
  'mark',
  'message',
  'navigate',
  'note',
  'on',
  'operation',
  'pause',
  'play',
  'private',
  'provider',
  'renderer',
  'route',
  'run',
  'seek',
  'send',
  'sequence',
  'setup',
  'shown',
  'stagger',
  'step',
  'stop',
  'styles',
  'target',
  'then',
  'timeline',
  'to',
  'toggle',
  'topic',
  'unlisted',
  'using',
  'with',
];

const BINARY_OPERATORS = [
  '+',
  '-',
  '*',
  '/',
  '%',
  '**',
  '==',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
  '&&',
  '||',
];

/** Whether the CST of `nodes` (from the first start to the last end) spans more than one line. */
function spansLines(first: CstNode | undefined, last: CstNode | undefined): boolean {
  return (
    first !== undefined && last !== undefined && first.range.start.line !== last.range.end.line
  );
}

/**
 * Whether a keyword token is part of a name or a unit (a datatype rule such as
 * Identifier: a parameter called `duration`, `5s`), not the keyword itself.
 */
function inDatatypeRule(cst: CstNode): boolean {
  const rule = cst.grammarSource
    ? AstUtils.getContainerOfType(cst.grammarSource, GrammarAST.isParserRule)
    : undefined;
  return rule !== undefined && GrammarUtils.isDataTypeRule(rule);
}

/** Whether the token after `cst` starts on a later line (a list written over several lines). */
/** The token after `cst` is a block or a spaced keyword (`as`, `for`), which prepends its own space. */
function bringsOwnSpace(cst: CstNode): boolean {
  const next = CstUtils.getNextNode(cst, false)?.text ?? '';
  return (
    next.startsWith('[') || SPACED_KEYWORDS.some(keyword => new RegExp(`^${keyword}\\b`).test(next))
  );
}

function lineBreakAfter(cst: CstNode): boolean {
  const next = CstUtils.getNextNode(cst, false);
  return next !== undefined && next.range.start.line > cst.range.end.line;
}

/**
 * The keyword CST nodes of each node, by keyword, collected in one walk of its
 * CST (as `GrammarUtils.findNodesForKeyword` does for one keyword: a child
 * node's subtree is skipped). The rules ask for some sixty keywords per node;
 * one walk instead of one per keyword keeps large documents fast.
 */
const keywordIndex = new WeakMap<AstNode, Map<string, CstNode[]>>();

function keywordsOf(node: AstNode): Map<string, CstNode[]> {
  const cached = keywordIndex.get(node);
  if (cached) return cached;
  const index = new Map<string, CstNode[]>();
  keywordIndex.set(node, index);
  const root = node.$cstNode;
  if (!root) return index;
  const iterator = CstUtils.streamCst(root).iterator();
  for (let next = iterator.next(); !next.done; next = iterator.next()) {
    const cst = next.value;
    if (cst.astNode !== root.astNode) {
      iterator.prune();
      continue;
    }
    if (GrammarAST.isKeyword(cst.grammarSource) && !inDatatypeRule(cst)) {
      const value = cst.grammarSource.value;
      const nodes = index.get(value);
      if (nodes) nodes.push(cst);
      else index.set(value, [cst]);
    }
  }
  return index;
}

/** The keyword CST nodes of `node` itself (not of its children, not in names), in order. */
function ownKeywords(node: AstNode, keyword: string): CstNode[] {
  return keywordsOf(node).get(keyword) ?? [];
}

/**
 * Next line, indented one level; an existing blank line before it is kept,
 * more are collapsed to one (Langium picks the first move that fits).
 */
const INDENT_KEEP_ONE_BLANK_LINE = Formatting.fit(Formatting.indent(), {
  options: {},
  moves: [{ tabs: 1, lines: 2 }],
});

const region = (formatter: NodeFormatter<AstNode>, nodes: CstNode[]): FormattingRegion =>
  formatter.cst(nodes);

/** Apply the formatting rules of `node` (called for every node of the document). */
export function formatNode(node: AstNode, formatter: NodeFormatter<AstNode>): void {
  if (isProgram(node) || isLibrary(node)) {
    formatTopLevel(node, formatter);
    return;
  }

  // Arrays and objects: commas and (when written over several lines) one element per line
  if (isArrayLiteral(node) || isObjectLiteral(node) || isFieldsType(node)) {
    formatCollection(node, formatter);
    if (isFieldsType(node)) formatType(node, formatter);
    return;
  }
  if (isTypeAnnotation(node) || isTypeField(node)) {
    formatType(node, formatter);
    return;
  }

  // `languages { * "en-US" "English"` aligns the other entries under the
  // default one's code (four spaces in): left as written
  if (isLanguagesBlock(node)) return;

  formatBlocks(node, formatter);
  formatTokens(node, formatter);
}

/** Top-level statements one per line; a blank line before block declarations. */
function formatTopLevel(node: AstNode, formatter: NodeFormatter<AstNode>): void {
  const statements = isProgram(node)
    ? node.statements
    : isLibrary(node)
      ? [...node.imports, ...node.actions, ...node.messages].sort(
          (a, b) => (a.$cstNode?.offset ?? 0) - (b.$cstNode?.offset ?? 0)
        )
      : [];
  if (isLibrary(node)) {
    formatter.keyword('library').append(Formatting.oneSpace());
  }
  statements.forEach((statement, index) => {
    const isFirst = index === 0 && !isLibrary(node);
    if (isFirst) {
      formatter.node(statement).prepend(Formatting.noIndent());
      return;
    }
    // A comment right above the declaration (JSDoc, a section banner) belongs
    // to it: the blank line goes above the comment, which stays as written
    const previous = statement.$cstNode
      ? CstUtils.getPreviousNode(statement.$cstNode, true)
      : undefined;
    const commented = previous?.hidden === true && /^\/[/*]/.test(previous.text);
    const block =
      !commented &&
      (isRegularActionDefinition(statement) ||
        isEndableActionDefinition(statement) ||
        isEventActionDefinition(statement) ||
        isTimeline(statement) ||
        isLanguagesBlock(statement) ||
        isInitBlock(statement));
    formatter
      .node(statement)
      .prepend(
        block
          ? Formatting.newLines(2, { allowLess: false })
          : Formatting.fit(Formatting.newLine(), Formatting.newLines(2))
      );
  });
}

/**
 * `[ … ]` and `{ … }` blocks of statements or events: multi-line blocks get
 * one entry per line, indented; one-line blocks single spaces.
 */
function formatBlocks(node: AstNode, formatter: NodeFormatter<AstNode>): void {
  for (const [open, close] of [
    ['[', ']'],
    ['{', '}'],
  ] as const) {
    const opens = ownKeywords(node, open);
    const closes = ownKeywords(node, close);
    opens.forEach((openNode, index) => {
      const closeNode = closes[index];
      if (!closeNode) return;
      const openRegion = region(formatter, [openNode]);
      const closeRegion = region(formatter, [closeNode]);
      const inner = formatter.interior(openRegion, closeRegion);
      if (spansLines(openNode, closeNode)) {
        inner.prepend(INDENT_KEEP_ONE_BLANK_LINE);
        closeRegion.prepend(Formatting.newLine());
      } else {
        inner.prepend(Formatting.oneSpace());
        closeRegion.prepend(Formatting.oneSpace());
      }
      // `] [` between a start and an end block
      if (open === '[' && index > 0) {
        openRegion.prepend(Formatting.oneSpace());
      }
    });
    // A `{` / `[` that opens a block follows its header (on the same line) with one space
    for (const openNode of opens) {
      const previous = CstUtils.getPreviousNode(openNode, false);
      if (previous && previous.range.end.line === openNode.range.start.line) {
        region(formatter, [openNode]).prepend(Formatting.oneSpace());
      }
    }
  }
}

/** Spacing of keywords, punctuation and operators owned by `node`. */
function formatTokens(node: AstNode, formatter: NodeFormatter<AstNode>): void {
  for (const keyword of SPACED_KEYWORDS) {
    for (const cst of ownKeywords(node, keyword)) {
      region(formatter, [cst]).append(Formatting.oneSpace());
      // `"t"   in "#stage"` → `"t" in "#stage"`; a keyword starting a line keeps its line break.
      // A direct child of a timeline gets its own line from `formatBlocks`, even when it was
      // written on the line of the previous one (`route "a" at 1s route "b" at 2s`)
      const startsTimelineChild =
        isTimeline(node.$container) && node.$cstNode?.offset === cst.offset;
      const previous = CstUtils.getPreviousNode(cst, false);
      if (!startsTimelineChild && previous && previous.range.end.line === cst.range.start.line) {
        region(formatter, [cst]).prepend(Formatting.oneSpace());
      }
    }
  }
  for (const cst of ownKeywords(node, ',')) {
    region(formatter, [cst]).prepend(Formatting.noSpace());
    // A list written over several lines keeps its line breaks and indentation
    if (!lineBreakAfter(cst)) region(formatter, [cst]).append(Formatting.oneSpace());
  }
  for (const cst of ownKeywords(node, ':')) {
    region(formatter, [cst]).prepend(Formatting.noSpace()).append(Formatting.oneSpace());
  }
  for (const cst of ownKeywords(node, '=')) {
    region(formatter, [cst]).surround(Formatting.oneSpace());
  }
  // An open range (`at 5s.. [`, `at 5s.. fadeIn()`) has nothing after its `..`: no space
  // before it, one after it. In a stagger (`at 2s.. with`, `at 2s.. [`) the next token
  // brings its own space.
  const openRange = isTimeRange(node) && isOpenTimeRange(node);
  for (const keyword of ['..', '.']) {
    for (const cst of ownKeywords(node, keyword)) {
      if (keyword === '..' && (openRange || isStaggerBlock(node))) {
        region(formatter, [cst]).prepend(Formatting.noSpace());
        if (openRange && !lineBreakAfter(cst) && !bringsOwnSpace(cst)) {
          region(formatter, [cst]).append(Formatting.oneSpace());
        }
      } else {
        region(formatter, [cst]).surround(Formatting.noSpace());
      }
    }
  }
  for (const keyword of ['@', '@@', '$']) {
    for (const cst of ownKeywords(node, keyword)) {
      region(formatter, [cst]).append(Formatting.noSpace());
    }
  }

  // Calls: `name(a, b)`; a call written over several lines keeps its layout
  if (
    isOperationCall(node) ||
    isMessageCall(node) ||
    isMessageDeclaration(node) ||
    node.$type.endsWith('ActionDefinition')
  ) {
    const opens = ownKeywords(node, '(');
    const closes = ownKeywords(node, ')');
    if (opens[0] && closes[0] && !spansLines(opens[0], closes[0])) {
      region(formatter, [opens[0]]).prepend(Formatting.noSpace()).append(Formatting.noSpace());
      region(formatter, [closes[0]]).prepend(Formatting.noSpace());
    }
  } else {
    // `if (…)`, `for (…)`, parenthesised expressions
    for (const cst of ownKeywords(node, '(')) {
      region(formatter, [cst]).append(Formatting.noSpace());
    }
    for (const cst of ownKeywords(node, ')')) {
      region(formatter, [cst]).prepend(Formatting.noSpace());
    }
  }

  if (isBinaryExpression(node) || isBinaryTimeExpression(node)) {
    for (const operator of BINARY_OPERATORS) {
      for (const cst of ownKeywords(node, operator)) {
        region(formatter, [cst]).surround(Formatting.oneSpace());
      }
    }
  }
  if (isUnaryExpression(node)) {
    for (const operator of ['!', '-']) {
      for (const cst of ownKeywords(node, operator)) {
        region(formatter, [cst]).append(Formatting.noSpace());
      }
    }
  }
  if (isRelativeTimeLiteral(node)) {
    formatter.keyword('+').append(Formatting.noSpace());
  }
  // `5 s` → `5s`
  if ((isTimeLiteral(node) || isRelativeTimeLiteral(node) || isTimeValue(node)) && node.unit) {
    formatter.property('unit').prepend(Formatting.noSpace());
  }
}

function itemsOf(node: AstNode): readonly AstNode[] {
  if (isArrayLiteral(node)) return node.elements;
  if (isObjectLiteral(node)) return node.properties;
  return isFieldsType(node) ? node.fields : [];
}

/** `"a" | "b"`, `string[]`, `(string | number)[]`, `{ title: string, year?: number }` */
function formatType(node: AstNode, formatter: NodeFormatter<AstNode>): void {
  const each = (keyword: string) => ownKeywords(node, keyword).map(cst => region(formatter, [cst]));
  for (const bar of each('|')) bar.surround(Formatting.oneSpace());
  for (const mark of each('?')) mark.prepend(Formatting.noSpace());
  for (const colon of each(':')) {
    colon.prepend(Formatting.noSpace()).append(Formatting.oneSpace());
  }
  for (const open of each('[')) open.surround(Formatting.noSpace());
  for (const open of each('(')) open.append(Formatting.noSpace());
  for (const close of each(')')) close.prepend(Formatting.noSpace());
}

/** Arrays and objects: `[a, b]` on one line; one element per line when written over several. */
function formatCollection(node: AstNode, formatter: NodeFormatter<AstNode>): void {
  const [open, close] = isArrayLiteral(node) ? ['[', ']'] : ['{', '}'];
  const openNode = ownKeywords(node, open)[0];
  const closeNode = ownKeywords(node, close)[0];
  for (const cst of ownKeywords(node, ',')) {
    region(formatter, [cst]).prepend(Formatting.noSpace());
  }
  for (const cst of ownKeywords(node, ':')) {
    region(formatter, [cst]).prepend(Formatting.noSpace()).append(Formatting.oneSpace());
  }
  const items = itemsOf(node);
  if (spansLines(openNode, closeNode) && items.length > 0) {
    formatter.nodes(...items).prepend(Formatting.indent());
    if (closeNode) region(formatter, [closeNode]).prepend(Formatting.newLine());
    return;
  }
  for (const cst of ownKeywords(node, ',')) {
    region(formatter, [cst]).append(Formatting.oneSpace());
  }
  if (openNode && closeNode && items.length > 0) {
    // Arrays hug their brackets (`["#a", "#b"]`), objects get spaces (`{ a: 1 }`)
    const spacing = isArrayLiteral(node) ? Formatting.noSpace() : Formatting.oneSpace();
    region(formatter, [openNode]).append(spacing);
    region(formatter, [closeNode]).prepend(spacing);
  }
}
