/** What the host module of a program says, as far as its files tell (spec 072, D1). */
import * as path from 'node:path';
import { moduleFileCandidates } from '@eligian/shared-utils';
import { type AstNode, AstUtils } from 'langium';
import { extensionsImportOf } from '../compiler/operations/host-operations.js';
import { isProgram } from '../generated/ast.js';
import type { Mention } from './mentions.js';
import { programFiles, readFromDisk } from './program-files.js';

/** The texts of the module and of the files it imports; undefined when it cannot be read */
type Texts = readonly string[] | undefined;

/** A module can change before the next validation of the same program */
const read = new WeakMap<AstNode, { readonly texts: Texts }>();
export const forgetHostTexts = (root: AstNode): void => {
  read.delete(root);
};

function textsOf(modulePath: string, program: string): Texts {
  const named = path.resolve(path.dirname(program), modulePath);
  const file = moduleFileCandidates(named).find(each => readFromDisk(each) !== undefined);
  return file === undefined
    ? undefined
    : [...programFiles(file).values()].filter((text): text is string => text !== undefined);
}

/**
 * Also true when nothing is known: for what stands in a library, whose program can have a host
 * module, and for a module that cannot be read.
 */
export function hostMentions(at: AstNode, text: Mention): boolean {
  const { uri, parseResult } = AstUtils.getDocument(at);
  const root = parseResult.value;
  if (!isProgram(root)) return true;
  const module = extensionsImportOf(root);
  if (!module) return false;
  const known = read.get(root) ?? {
    texts: module.path ? textsOf(module.path, uri.fsPath) : undefined,
  };
  read.set(root, known);
  return !known.texts || known.texts.some(each => text.test(each));
}
