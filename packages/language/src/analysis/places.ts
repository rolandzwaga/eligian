/** How a finding says where something else is. */
import { type AstNode, AstUtils, type LangiumDocument, UriUtils } from 'langium';
import { spanOf } from './removal.js';
import type { Found } from './rule.js';

const MOST_PLACES = 4;
const lineOf = (node: AstNode): number => (node.$cstNode?.range.start.line ?? 0) + 1;
export const listed = (names: readonly string[]): string =>
  names.length < 2
    ? names.join()
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** `line 12, line 40 and ../b/main.eligian:7`, with a number for what does not fit */
export function placesText(from: LangiumDocument, nodes: readonly AstNode[]): string {
  const shown = nodes.slice(0, nodes.length > MOST_PLACES ? MOST_PLACES - 1 : MOST_PLACES);
  const places = shown.map(node => {
    const { uri } = AstUtils.getDocument(node);
    return uri.toString() === from.uri.toString()
      ? `line ${lineOf(node)}`
      : `${UriUtils.relative(UriUtils.dirname(from.uri), uri)}:${lineOf(node)}`;
  });
  const rest = nodes.length - shown.length;
  return listed([...places, ...(rest > 0 ? [`${rest} more`] : [])]);
}

/** The name in the source of an action */
export const nameOf = (action: AstNode & { readonly name: string }): Found['at'] => {
  const { offset, end } = spanOf(action);
  const text = action.$cstNode?.text ?? '';
  const at = new RegExp(`\\b${action.name}\\b`).exec(text)?.index;
  return at === undefined
    ? { offset, end }
    : { offset: offset + at, end: offset + at + action.name.length };
};
