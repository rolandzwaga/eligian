/**
 * After a syntax error the parser returns nodes without parts that the generated types say are
 * always there. Nothing may throw on them: the syntax error is what helps, not a crash of a check.
 */
import * as path from 'node:path';
import { type LangiumDocument, URI } from 'langium';
import { NodeFileSystem } from 'langium/node';
import { describe, expect, it, vi } from 'vitest';
import { analyze } from '../analysis/analyze.js';
import { projectGraph } from '../analysis/graph.js';
import { createEligianServices } from '../eligian-module.js';
import { messageText } from '../utils/diagnostic-message.js';

const { shared, Eligian } = createEligianServices(NodeFileSystem);

const PROGRAM = `extensions "./host.ts" { operation go(a: string) controller Box(count: number) setup }
import { helper as h } from "./lib.eligian"
const beat = 2s
action show(selector: string) [
  selectElement(selector)
  if (true && 1 + 2 > 2) { addClass("on") } else { removeClass("on") }
  for (item in ["a", "b"]) { setData({ "operationdata.name": @@item }) }
  log("a" + @beat) go("x")
  animate({ opacity: 1 }, 500)
]
on event "done" action finished(detail) [ h("#t") ]
timeline "main" in "#app" using raf {
  on enter [ on click "#t" run show("#t") on key "Escape" seek intro ]
  at 0s..1s as intro show("#t")
  at intro.end..@beat [ selectElement("#a") ] [ h("#b") ]
  stagger 1s ["#a", "#b"] with show() for 1s
  sequence { show("#a") for 1s h("#b") for 2s }
}
`;

let count = 0;
async function build(text: string): Promise<LangiumDocument> {
  const uri = URI.file(path.join(__dirname, '__fixtures__', `half-typed-${count++}.eligian`));
  const document = shared.workspace.LangiumDocumentFactory.fromString(text, uri);
  shared.workspace.LangiumDocuments.addDocument(document);
  await shared.workspace.DocumentBuilder.build([document], { validation: true });
  return document;
}

function release(document: LangiumDocument): void {
  shared.workspace.LangiumDocuments.deleteDocument(document.uri);
  shared.workspace.IndexManager.remove(document.uri);
}

/** What throws at `offset`, by feature */
async function crashesOf(document: LangiumDocument, offset: number): Promise<string[]> {
  const { lsp } = Eligian;
  const textDocument = { uri: document.uri.toString() };
  const position = document.textDocument.positionAt(offset);
  const range = {
    start: { line: 0, character: 0 },
    end: document.textDocument.positionAt(document.textDocument.getText().length),
  };
  const at = { textDocument, position };
  const features: Record<string, () => unknown> = {
    outline: () => lsp.DocumentSymbolProvider?.getSymbols(document, { textDocument }),
    inlayHints: () => lsp.InlayHintProvider?.getInlayHints(document, { textDocument, range }),
    hover: () => lsp.HoverProvider?.getHoverContent(document, at),
    completion: () => lsp.CompletionProvider?.getCompletion(document, at),
    signature: () => lsp.SignatureHelp?.provideSignatureHelp(document, at),
    definition: () => lsp.DefinitionProvider?.getDefinition(document, at),
    codeActions: () =>
      lsp.CodeActionProvider?.getCodeActions(document, {
        textDocument,
        range: { start: position, end: position },
        context: { diagnostics: document.diagnostics ?? [] },
      }),
  };
  const analysis = () => analyze({ documents: [document], wholeProject: true });
  const graph = () => JSON.stringify(projectGraph([document]));
  Object.assign(features, { analysis, graph });
  const messages = (document.diagnostics ?? []).map(({ message }) => messageText(message));
  const crashes = [
    ...(document.diagnostics ?? [])
      .filter(({ code }) => code === 'validation-exception')
      .map(({ message }) => messageText(message)),
    ...messages.filter(message => /''|""|undefined/.test(message)),
  ];
  for (const [name, run] of Object.entries(features)) {
    try {
      await run();
    } catch (error) {
      crashes.push(`${name}: ${(error as Error).message}`);
    }
  }
  return crashes;
}

/** The program without its token at `start`, and with nothing after it */
const variants = [...PROGRAM.matchAll(/"[^"]*"|\w+|\S/g)].flatMap(({ 0: token, index: start }) => [
  { token, at: start, text: PROGRAM.slice(0, start) + PROGRAM.slice(start + token.length) },
  { token, at: start + token.length, text: PROGRAM.slice(0, start + token.length) },
]);

describe('half-typed programs', () => {
  it('make no validator and no editor feature throw', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const crashes: Record<string, string> = {};
    for (const { token, at, text } of variants) {
      const document = await build(text);
      for (const crash of await crashesOf(document, at)) {
        crashes[crash] ??= `${token} at ${at}: …${text.slice(Math.max(0, at - 40), at + 20)}`;
      }
      release(document);
    }
    // The quick fixes catch what they throw, and write it there
    const logged = consoleError.mock.calls.map(String).filter(line => line.includes('CodeActions'));
    consoleError.mockRestore();
    expect(crashes).toEqual({});
    expect(logged).toEqual([]);
  }, 60_000);

  const program = (action: string, timeline = '', imports = '') => `${imports}
action one(selector) [ selectElement(selector) ${action} ]
timeline "m" in "main" using raf { ${timeline} at 0s..1s one("p") }`;

  it.each([
    ['a call without a name', program('', 'on enter [ on click "a" run ("p") ]')],
    ['a stagger call without a name', program('', 'stagger 1s ["a"] with ("p") for 1s')],
    ['an import without a name', program('', '', 'import { as x } from "./lib.eligian"')],
    ['an if without a condition', program('if')],
    ['a for without a collection', program('for')],
    ['a value without a name', program('log(@ )')],
    ['a condition that stops', program('if (selector &&) { log(1) }')],
    ['a concatenation that stops', program('log(1 + )')],
  ])('%s is a syntax error, and nothing else', async (_name, text) => {
    const library = shared.workspace.LangiumDocumentFactory.fromString(
      'library lib\naction helper() [ selectElement("p") ]',
      URI.file(path.join(__dirname, '__fixtures__', 'lib.eligian'))
    );
    shared.workspace.LangiumDocuments.addDocument(library);
    const document = await build(text);
    expect(() => analyze({ documents: [document, library], wholeProject: true })).not.toThrow();
    release(document);
    release(library);
    expect((document.diagnostics ?? []).map(({ code }) => code)).toEqual(['syntax-error']);
  });

  it.each([
    ['an action', 'action (x) [ ]'],
    ['a host operation', 'extensions "./h.ts" { operation (a: string) operation go() }'],
  ])('%s without a name leaves the operations in completion', async (_name, text) => {
    const document = await build(`${text}\naction a() [  ]`);
    const offset = document.textDocument.getText().length - 2;
    const list = await Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument: { uri: document.uri.toString() },
      position: document.textDocument.positionAt(offset),
    });
    release(document);
    expect(list?.items.map(({ insertText }) => insertText)).toContain('selectElement');
  });
});
