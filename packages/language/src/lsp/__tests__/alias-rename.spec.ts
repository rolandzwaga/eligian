/** Rename with an import alias (`import { go as run1 }`): the program still compiles after it (F008). */
import { EmptyFileSystem, URI } from 'langium';
import { beforeEach, expect, it } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { createEligianServices } from '../../eligian-module.js';

const LIBRARY = 'library l\naction go(box) [ selectElement(box) ]\n';
const PROGRAM = `import { go as run1 } from "./l.eligian"
timeline "t" in "body" using raf { at 0s..1s run1("body") at 1s..2s run1("body") }
`;

let services: ReturnType<typeof createEligianServices>;
beforeEach(() => {
  services = createEligianServices(EmptyFileSystem);
});

async function build(files: Readonly<Record<string, string>>, folder: string) {
  const { LangiumDocumentFactory, LangiumDocuments, DocumentBuilder } = services.shared.workspace;
  const documents = Object.entries(files).map(([name, text]) =>
    LangiumDocumentFactory.fromString(text, URI.parse(`file:///${folder}/${name}.eligian`))
  );
  for (const document of documents) LangiumDocuments.addDocument(document);
  await DocumentBuilder.build(documents, { validation: true });
  const errors = documents.flatMap(({ diagnostics = [] }) =>
    diagnostics.filter(({ severity }) => severity === 1)
  );
  expect(errors).toEqual([]);
  return documents;
}

it.each([
  ['the action in its library', 'l', 'go(', ['walk', 'walk as run1', 'run1']],
  ['the alias at a call', 'main', 'run1(', ['go', 'go as walk', 'walk']],
  ['the alias at its import', 'main', 'run1 }', ['go', 'go as walk', 'walk']],
])('renames %s', async (_what, file, at, [declared, imported, called]) => {
  const documents = await build({ l: LIBRARY, main: PROGRAM }, 'before');
  const document = documents[file === 'l' ? 0 : 1];
  const edit = await services.Eligian.lsp.RenameProvider!.rename(document, {
    textDocument: { uri: document.uri.toString() },
    position: document.textDocument.positionAt(document.textDocument.getText().indexOf(at) + 1),
    newName: 'walk',
  });
  const [l, main] = documents.map(({ textDocument, uri }) =>
    TextDocument.applyEdits(textDocument, edit?.changes?.[uri.toString()] ?? [])
  );
  expect(l).toContain(`action ${declared}(box)`);
  expect(main).toContain(`import { ${imported} }`);
  expect(main.split(`${called}("body")`)).toHaveLength(3);
  await build({ l, main }, 'after');
});
