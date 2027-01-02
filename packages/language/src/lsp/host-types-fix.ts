/**
 * What the types of a host module can write into `extensions` (spec 070, D16): the quick fix of
 * `host-module-mismatch`, and *Write down the types of the module* on an operation or a controller
 * that leaves types out.
 */
import { AstUtils, CstUtils, type LangiumDocument } from 'langium';
import {
  type CodeAction,
  CodeActionKind,
  type Diagnostic,
  type Range,
  type TextEdit,
} from 'vscode-languageserver-protocol';
import { isExtensionsImport, isHostController, isHostOperation } from '../generated/ast.js';
import { hostTypesOf } from '../typing/host-types.js';
import { type Field, has, isWritable, showFields, showType } from '../typing/types.js';
import { HOST_MODULE_MISMATCH_CODE } from '../validators/codes.js';
import type { HostMismatchData } from '../validators/host-types-validator.js';

const edit = (document: LangiumDocument, edits: readonly TextEdit[]): CodeAction['edit'] => ({
  changes: { [document.uri.toString()]: [...edits] },
});

const mismatchActions = (
  document: LangiumDocument,
  diagnostics: readonly Diagnostic[]
): CodeAction[] =>
  diagnostics.flatMap(diagnostic => {
    const data = diagnostic.data as Partial<HostMismatchData> | undefined;
    if (data?.code !== HOST_MODULE_MISMATCH_CODE || !data.replacement) return [];
    return [
      {
        title: `Change to '${data.replacement}', as in the module`,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        isPreferred: true,
        edit: edit(document, [{ range: diagnostic.range, newText: data.replacement }]),
      },
    ];
  });

/** The types that the declaration at `range` leaves out and its module knows */
function writeDownAction(document: LangiumDocument, range: Range): CodeAction[] {
  const root = document.parseResult.value.$cstNode;
  const offset = document.textDocument.offsetAt(range.start);
  const leaf = root && CstUtils.findLeafNodeAtOffset(root, offset);
  const declaration =
    AstUtils.getContainerOfType(leaf?.astNode, isHostOperation) ??
    AstUtils.getContainerOfType(leaf?.astNode, isHostController);
  const types = hostTypesOf(AstUtils.getContainerOfType(declaration, isExtensionsImport));
  if (!declaration?.$cstNode || !types) return [];
  const kind = isHostOperation(declaration) ? types.operations : types.controllers;
  const { takes = {}, gives = {} } = kind?.[declaration.name] ?? {};

  const after = (end: number, newText: string): TextEdit => {
    const position = document.textDocument.positionAt(end);
    return { range: { start: position, end: position }, newText };
  };
  const parameters = declaration.parameters.flatMap(({ name, type, $cstNode }) =>
    type || !$cstNode || !has(takes, name) || !isWritable(takes[name].type)
      ? []
      : [after($cstNode.end, `: ${showType(takes[name].type)}`)]
  );
  // What went in comes out as well: only what is new
  const results: [string, Field][] = Object.entries(gives).filter(
    ([name, { type }]) => !has(takes, name) && isWritable(type)
  );
  const result =
    isHostOperation(declaration) && !declaration.result && results.length > 0
      ? [after(declaration.$cstNode.end, `: ${showFields(Object.fromEntries(results))}`)]
      : [];
  const edits = [...parameters, ...result];
  return edits.length === 0
    ? []
    : [
        {
          title: `Write down the types that the module gives '${declaration.name}'`,
          kind: CodeActionKind.RefactorRewrite,
          edit: edit(document, edits),
        },
      ];
}

export const hostTypesCodeActions = (
  document: LangiumDocument,
  range: Range,
  diagnostics: readonly Diagnostic[]
): CodeAction[] => [...mismatchActions(document, diagnostics), ...writeDownAction(document, range)];
