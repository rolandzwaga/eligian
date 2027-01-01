import { createEligianServices } from '@eligian/language';
import { EmptyFileSystem, URI } from 'langium';
import { expect, test, vi } from 'vitest';
import { createTypedFilesHandlers } from '../typed-files.js';

test('validates the programs again that use such a file, and no others', async () => {
  const { shared } = createEligianServices(EmptyFileSystem);
  const { DocumentBuilder, LangiumDocuments, LangiumDocumentFactory } = shared.workspace;
  const add = (name: string, text: string) =>
    LangiumDocuments.addDocument(
      LangiumDocumentFactory.fromString(text, URI.parse(`file:///w/${name}.eligian`))
    );
  add('with', 'extensions "./host.ts" { operation go() }');
  add('without', 'styles "./a.css"');
  add('json', 'init [ loadJson("./a.json") ]');
  add('empty', '');
  const update = vi.spyOn(DocumentBuilder, 'update').mockResolvedValue();
  const { onHostTypes, onDataFiles } = createTypedFilesHandlers(shared);
  await onHostTypes();
  await onDataFiles();
  expect(update.mock.calls.map(([changed]) => changed.map(String))).toEqual([
    ['file:///w/with.eligian'],
    ['file:///w/json.eligian'],
  ]);
});
