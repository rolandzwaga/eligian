/** Which part of a text to take out to remove a declaration. */
import type { AstNode } from 'langium';
import type { Span } from './rule.js';

/** Its own JSDoc goes with it */
const DOC_ABOVE = /(?:^|\n)([ \t]*\/\*\*(?:(?!\*\/)[\s\S])*\*\/[ \t]*\r?\n)$/;

export const spanOf = (node: AstNode): Span => ({
  offset: node.$cstNode?.offset ?? 0,
  end: node.$cstNode?.end ?? 0,
});

/** A whole declaration: with its lines when nothing else is on them, and one empty line less. */
export function removalOf(text: string, node: AstNode): Span {
  const { offset, end } = spanOf(node);
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const rest = /^[ \t]*(?:\r?\n|$)/.exec(text.slice(end));
  const alone = /^[ \t]*$/.test(text.slice(lineStart, offset)) && rest;
  if (!alone) {
    const space = /^[ \t]*/.exec(text.slice(end))?.[0].length ?? 0;
    return { offset, end: end + space };
  }
  const doc = DOC_ABOVE.exec(text.slice(0, lineStart))?.[1].length ?? 0;
  const from = lineStart - doc;
  const until = end + rest[0].length;
  const emptyBefore = from === 0 || /\n[ \t]*\r?\n$/.test(text.slice(0, from));
  const emptyAfter = /^[ \t]*\r?\n/.exec(text.slice(until));
  return { offset: from, end: until + (emptyBefore && emptyAfter ? emptyAfter[0].length : 0) };
}

/** One of a list with commas; the whole `list` when it is the only one. */
export function removalFromList(
  text: string,
  item: AstNode,
  items: readonly AstNode[],
  list: AstNode
): Span {
  const index = items.indexOf(item);
  if (items.length === 1) return removalOf(text, list);
  return index === 0
    ? { offset: spanOf(item).offset, end: spanOf(items[1]).offset }
    : { offset: spanOf(items[index - 1]).end, end: spanOf(item).end };
}
