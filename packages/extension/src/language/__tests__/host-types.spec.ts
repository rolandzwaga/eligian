import { createEligianServices } from '@eligian/language';
import { EmptyFileSystem, URI } from 'langium';
import { expect, test, vi } from 'vitest';
import { createHostTypesHandler } from '../host-types.js';

test('validates the programs with a host module again, and no others', async () => {
  const { shared } = createEligianServices(EmptyFileSystem);
  const { DocumentBuilder, LangiumDocuments, LangiumDocumentFactory } = shared.workspace;
  const add = (name: string, text: string) =>
    LangiumDocuments.addDocument(
      LangiumDocumentFactory.fromString(text, URI.parse(`file:///w/${name}.eligian`))
    );
  add('with', 'extensions "./host.ts" { operation go() }');
  add('without', 'styles "./a.css"');
  add('empty', '');
  const update = vi.spyOn(DocumentBuilder, 'update').mockResolvedValue();
  await createHostTypesHandler(shared)();
  expect(update.mock.calls.map(([changed]) => changed.map(String))).toEqual([
    ['file:///w/with.eligian'],
  ]);
});
