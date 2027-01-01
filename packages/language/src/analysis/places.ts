/** How a finding says where something else is. */
import { type AstNode, AstUtils, type LangiumDocument, UriUtils } from 'langium';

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
