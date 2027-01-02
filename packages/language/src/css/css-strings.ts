/**
 * Where a program has a class name or a selector in a string: operation and action arguments (by
 * their roles), a `with` selector, `on <event> "<sel>"`, `at … target "<sel>"`, and the container
 * of a timeline and of its scroll provider. The checks, hover, completion, Go to Definition and the
 * references from a stylesheet all read this one list.
 */
import { type AstNode, type CstNode, CstUtils, GrammarUtils, type LangiumDocument } from 'langium';
import {
  isInteractionStatement,
  isOperationCall,
  isStaggerBlock,
  isStringLiteral,
  isTimedEvent,
  isTimeline,
  isWithStatement,
  type OperationCall,
} from '../generated/ast.js';
import { itemsOf } from '../typing/expression-types.js';
import { argumentTextKind, calledAction, textKinds } from '../typing/parameter-uses.js';

type CssRole = 'selector' | 'className';

/** What the text at `index` of `call` is for CSS */
export const argumentRole = (call: OperationCall, index: number): CssRole | undefined => {
  const kind = argumentTextKind(call, index);
  return kind === 'selector' || kind === 'className' ? kind : undefined;
};

export interface CssString {
  /** The string token, with its quotes */
  readonly token: CstNode;
  readonly role: CssRole;
  /** What the string says; undefined when the source is not complete */
  readonly value: string | undefined;
  /** It is looked for in the whole page, not only in the layout: the container of a timeline */
  readonly inPage?: true;
}

/** The class-name and selector strings that `node` itself has. */
export function cssStringsOf(node: AstNode): CssString[] {
  const selector = (token: CstNode | undefined, value: string | undefined): CssString[] =>
    token ? [{ token, role: 'selector', value }] : [];
  const property = (name: string, value: string | undefined) =>
    selector(GrammarUtils.findNodeForProperty(node.$cstNode, name), value);

  if (isOperationCall(node)) {
    return node.args.flatMap((arg, index) => {
      if (!isStringLiteral(arg) || !arg.$cstNode) return [];
      const role = argumentRole(node, index);
      return role ? [{ token: arg.$cstNode, role, value: arg.value }] : [];
    });
  }
  // `stagger 200ms ["#a", "#b"] with reveal()`: each element goes to the first parameter
  if (isStaggerBlock(node) && node.actionCall) {
    const action = calledAction(node.actionCall);
    const kind = action?.parameters[0] && textKinds(action).get(action.parameters[0].name);
    if (kind !== 'selector' && kind !== 'className') return [];
    return itemsOf(node.items).flatMap(({ value, node: at }) =>
      isStringLiteral(value) && value === at && at.$cstNode
        ? [{ token: at.$cstNode, role: kind, value: value.value }]
        : []
    );
  }
  if (isWithStatement(node)) {
    return isStringLiteral(node.selector)
      ? selector(node.selector.$cstNode, node.selector.value)
      : [];
  }
  if (isInteractionStatement(node)) return property('selector', node.selector);
  if (isTimedEvent(node)) return property('target', node.target);
  if (isTimeline(node))
    return [
      ...property('containerSelector', node.containerSelector),
      ...property('scrollSelector', node.scrollSelector),
    ].map(string => ({ ...string, inPage: true }));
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
