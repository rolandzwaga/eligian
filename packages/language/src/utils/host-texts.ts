/** Whether the host module of a program says something, as far as its files tell (spec 072, D1). */
import { type AstNode, AstUtils } from 'langium';
import { extensionsImportOf } from '../compiler/operations/host-operations.js';
import { isProgram } from '../generated/ast.js';
import { programFiles } from './program-files.js';

/**
 * Also true for what stands in a library: the host module is that of the program that uses it, which
 * is not known there.
 */
export function hostMentions(at: AstNode, text: RegExp): boolean {
  const document = AstUtils.getDocument(at);
  if (!isProgram(document.parseResult.value)) return true;
  if (!extensionsImportOf(at)) return false;
  // What the program itself says is no answer
  const [, ...others] = [...programFiles(document.uri.fsPath).values()];
  return others.some(content => content !== undefined && text.test(content));
}
