/**
 * A change validates the changed document and what depends on it, not every program: the call of
 * a built-in operation is a reference that never links, which made Langium relink them all (F001).
 */
import { DocumentState, URI } from 'langium';
import { parseHelper } from 'langium/test';
import { expect, test } from 'vitest';
import { createEligianServices } from '../eligian-module.js';
import type { Program } from '../generated/ast.js';
import { createMockFileSystem } from './mock-file-system.js';

const program = (body: string, head = '') =>
  `${head}\naction own() [ ${body} ]\ntimeline "T" in "#app" using raf { at 0s..1s own() }`;

test('only what depends on a change is validated again', async () => {
  const { fileSystemProvider, fs } = createMockFileSystem();
  const { shared, Eligian } = createEligianServices({ fileSystemProvider });
  const { DocumentBuilder, LangiumDocuments } = shared.workspace;
  DocumentBuilder.updateBuildOptions = { validation: true };
  const parse = parseHelper<Program>(Eligian);
  const files: Record<string, string> = {
    lib: 'library lib\naction glow() [ selectElement("#a") ]',
    user: program('glow()', 'import { glow } from "./lib.eligian"'),
    missing: program('later()', 'import { later } from "./lib.eligian"'),
    plain: program('selectElement("#a") addClass("x")'),
    changed: program('selectElement("#b")'),
  };
  const uriOf = (name: string) => `file:///w/${name}.eligian`;
  const documents = [];
  for (const [name, text] of Object.entries(files)) {
    fs.writeFile(uriOf(name), text);
    documents.push(await parse(text, { documentUri: uriOf(name) }));
  }
  await DocumentBuilder.build(documents, { validation: true });

  const validated = new Set<string>();
  DocumentBuilder.onDocumentPhase(DocumentState.Validated, document => {
    validated.add(document.uri.path.replace(/^.*\/|\.eligian$/g, ''));
  });
  const change = async (name: string, text: string) => {
    validated.clear();
    fs.writeFile(uriOf(name), text);
    await DocumentBuilder.update([URI.parse(uriOf(name))], []);
    return [...validated].sort();
  };
  const errorsOf = (name: string) =>
    (LangiumDocuments.getDocument(URI.parse(uriOf(name)))?.diagnostics ?? [])
      .map(d => String(d.message))
      .filter(message => !message.startsWith('Unknown CSS'));

  // `missing` has a reference that a change may resolve, so it is tried again each time, and
  // with it the library it imports; `plain` and `user` are not
  expect(await change('changed', program('selectElement("#c")'))).toEqual([
    'changed',
    'lib',
    'missing',
  ]);
  expect(errorsOf('missing')).not.toEqual([]);

  // The action it waits for appears in the library
  expect(await change('lib', `${files.lib}\naction later() [ selectElement("#a") ]`)).toEqual([
    'lib',
    'missing',
    'user',
  ]);
  expect(errorsOf('missing')).toEqual([]);

  // … and disappears again, with the other one
  expect(await change('lib', 'library lib\naction other() [ selectElement("#a") ]')).toEqual([
    'lib',
    'missing',
    'user',
  ]);
  expect(errorsOf('missing')).not.toEqual([]);
  expect(errorsOf('user')).not.toEqual([]);
});
