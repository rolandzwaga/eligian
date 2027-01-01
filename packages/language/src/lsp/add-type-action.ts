/** *Add type*: writes what an action uses a parameter for next to it (spec 070, D11) */
import { AstUtils, CstUtils, type LangiumDocument } from 'langium';
import { type CodeAction, CodeActionKind, type Range } from 'vscode-languageserver-protocol';
import { isParameter } from '../generated/ast.js';
import { inferredAnnotation } from '../typing/inferred-types.js';
import { shortened } from '../utils/string-utils.js';

const MAX_TITLE = 60;

export function addTypeCodeActions(document: LangiumDocument, range: Range): CodeAction[] {
  const root = document.parseResult.value.$cstNode;
  const offset = document.textDocument.offsetAt(range.start);
  const leaf =
    root &&
    (CstUtils.findLeafNodeAtOffset(root, offset) ??
      CstUtils.findLeafNodeBeforeOffset(root, offset));
  const parameter = AstUtils.getContainerOfType(leaf?.astNode, isParameter);
  const type = parameter && inferredAnnotation(parameter);
  if (!parameter?.$cstNode || !type) return [];
  const end = document.textDocument.positionAt(parameter.$cstNode.end);
  return [
    {
      title: `Add type to '${parameter.name}': ${shortened(type, MAX_TITLE)}`,
      kind: CodeActionKind.RefactorRewrite,
      edit: {
        changes: {
          [document.uri.toString()]: [{ range: { start: end, end }, newText: `: ${type}` }],
        },
      },
    },
  ];
}
