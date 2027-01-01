/** What nothing uses, in the language server: for the files of the open folder together */
import { createEligianServices, type EligiusLintParams } from '@eligian/language';
import { EmptyFileSystem, type LangiumDocument, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { registerUnusedCheck, UNUSED_CHECK_DELAY } from '../unused-check.js';

const uriOf = (name: string) => `file:///project/${name}.eligian`;
const LIBRARY =
  'library l\naction one() [ selectElement("p") ]\naction two() [ selectElement("p") ]\n';
const program = (names: string, call = 'one') =>
  `import { ${names} } from "./l.eligian"\ntimeline "t" in "body" using raf {\n  at 0s..1s ${call}()\n}\n`;

/** The language server's part, with a folder open unless `folder` is false */
function start(settings: Record<string, unknown> = {}, folder = true) {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  services.validation.Settings.apply(settings);
  const { workspace } = services.shared;
  if (folder) {
    vi.spyOn(workspace.WorkspaceManager, 'workspaceFolders', 'get').mockReturnValue([
      { name: 'project', uri: 'file:///project' },
    ]);
  }
  const sent: EligiusLintParams[] = [];
  registerUnusedCheck(services, params => sent.push(params));
  const write = async (texts: Record<string, string>) => {
    sent.length = 0;
    const documents = Object.entries(texts).map(([name, text]): LangiumDocument => {
      const uri = URI.parse(uriOf(name));
      if (workspace.LangiumDocuments.hasDocument(uri))
        workspace.LangiumDocuments.deleteDocument(uri);
      const document = workspace.LangiumDocumentFactory.fromString(text, uri);
      workspace.LangiumDocuments.addDocument(document);
      return document;
    });
    await workspace.DocumentBuilder.build(documents, { validation: true });
    await vi.advanceTimersByTimeAsync(UNUSED_CHECK_DELAY);
    return sent.map(({ programUri, files }) => [
      programUri,
      files.flatMap(({ diagnostics }) =>
        diagnostics.map(d => [d.code, d.range.start.line, d.severity, d.tags])
      ),
    ]);
  };
  return { services, write };
}

describe('registerUnusedCheck (the language server)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test('fades out what is unused, also in a library when a program changes', async () => {
    const { write } = start();
    expect(await write({ p: program('one, two'), l: LIBRARY })).toEqual([
      [uriOf('p'), [['unused-import', 0, 2, [1]]]],
    ]);
    // Only what changed is sent: the import is gone, and now the action of the library is unused
    expect(await write({ p: program('one') })).toEqual([
      [uriOf('l'), [['unused-action', 2, 4, [1]]]],
      [uriOf('p'), []],
    ]);
    expect(await write({ p: program('one') })).toEqual([]);
  });

  test('says nothing about a library without a folder: others may use it', async () => {
    expect(await start({}, false).write({ p: program('one'), l: LIBRARY })).toEqual([]);
  });

  test('says nothing when the setting is off', async () => {
    const { write } = start({ unused: false });
    expect(await write({ p: program('one, two'), l: LIBRARY })).toEqual([]);
  });

  test('has a quick fix that removes it', async () => {
    const { services, write } = start();
    await write({ p: program('one, two'), l: LIBRARY });
    const document = services.shared.workspace.LangiumDocuments.getDocument(URI.parse(uriOf('p')))!;
    const range = { start: { line: 0, character: 14 }, end: { line: 0, character: 17 } };
    // As the editor sends it back: without the data
    const actions = await services.lsp.CodeActionProvider!.getCodeActions(document, {
      textDocument: { uri: uriOf('p') },
      range,
      context: { diagnostics: [{ range, message: '', code: 'unused-import' }] },
    });
    expect(actions).toEqual([
      expect.objectContaining({
        title: "Remove 'two'",
        edit: {
          changes: {
            [uriOf('p')]: [
              {
                range: { start: { line: 0, character: 12 }, end: { line: 0, character: 17 } },
                newText: '',
              },
            ],
          },
        },
      }),
    ]);
  });
});
