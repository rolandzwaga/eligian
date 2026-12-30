/**
 * Where a program has a class name or a selector in a string: operation and action arguments (by
 * their roles), a `with` selector, `on <event> "<sel>"`, `at … target "<sel>"`, and the container
 * of a timeline and of its scroll provider. Hover, completion, Go to Definition and the references
 * from a stylesheet all read this one list.
 */
import { type AstNode, type CstNode, CstUtils, GrammarUtils, type LangiumDocument } from 'langium';
import {
  isInteractionStatement,
  isOperationCall,
  isStringLiteral,
  isTimedEvent,
  isTimeline,
  isWithStatement,
} from '../generated/ast.js';
import { argumentRole, type ParameterRole } from './parameter-roles.js';

export interface CssString {
  /** The string token, with its quotes */
  readonly token: CstNode;
  readonly role: ParameterRole;
}

/** The class-name and selector strings that `node` itself has. */
export function cssStringsOf(node: AstNode): CssString[] {
  const selector = (token: CstNode | undefined): CssString[] =>
    token ? [{ token, role: 'selector' }] : [];
  const property = (name: string) =>
    selector(GrammarUtils.findNodeForProperty(node.$cstNode, name));

  if (isOperationCall(node)) {
    return node.args.flatMap((arg, index) => {
      const role = isStringLiteral(arg) ? argumentRole(node, index) : undefined;
      return arg.$cstNode && role ? [{ token: arg.$cstNode, role }] : [];
    });
  }
  if (isWithStatement(node)) {
    return isStringLiteral(node.selector) ? selector(node.selector.$cstNode) : [];
  }
  if (isInteractionStatement(node)) return property('selector');
  if (isTimedEvent(node)) return property('target');
  if (isTimeline(node)) return [...property('containerSelector'), ...property('scrollSelector')];
  return [];
}

/** The class-name or selector string that the cursor at `offset` is in, between its quotes. */
export function cssStringAt(document: LangiumDocument, offset: number): CssString | undefined {
  const root = document.parseResult.value.$cstNode;
  const leaf = root && CstUtils.findLeafNodeAtOffset(root, offset);
  for (let node: AstNode | undefined = leaf?.astNode; node; node = node.$container) {
    const found = cssStringsOf(node).find(
      ({ token }) => token.offset < offset && offset < token.end
    );
    if (found) return found;
  }
  return undefined;
}
