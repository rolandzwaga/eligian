/** Hover, completion, *Add type* and hints from the types (spec 070, phase 8) */
import { EmptyFileSystem, type LangiumDocument } from 'langium';
import { describe, expect, it } from 'vitest';
import type { MarkupContent } from 'vscode-languageserver';
import { URI } from 'vscode-uri';
import { createEligianServices } from '../../eligian-module.js';
import type { EligianInlayHintProvider } from '../../lsp/eligian-inlay-hint-provider.js';

const { shared, Eligian } = createEligianServices(EmptyFileSystem);
let count = 0;

/** The document of `marked`, and the place of the `¦` in it */
async function open(marked: string, validation = false) {
  const offset = marked.indexOf('¦');
  const text = marked.replace('¦', '');
  const uri = URI.parse(`file:///editor/types-${count++}.eligian`);
  const document: LangiumDocument = shared.workspace.LangiumDocumentFactory.fromString(text, uri);
  shared.workspace.LangiumDocuments.addDocument(document);
  await shared.workspace.DocumentBuilder.build([document], { validation });
  const position = document.textDocument.positionAt(offset);
  return { document, text, position, textDocument: { uri: uri.toString() } };
}

const PLACE = 'action place(text, how) [\n selectElement("#a")\n setElementContent(text, how)\n]';
const CARDS = `action all(cards) [
  selectElement("#a")
  for (c in cards) { setElementText(@@c.title) if (@@c.year > 1) { setElementText(@@c.more) } }
]`;
const inEvent = (operations: string) =>
  `timeline "t" in "#app" using raf { at 0s..1s [ ${operations} ] [] }`;

describe('hover', () => {
  async function hover(marked: string): Promise<string> {
    const { document, position, textDocument } = await open(marked, true);
    const found = await Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument,
      position,
    });
    return ((found?.contents as MarkupContent | undefined)?.value ?? '').split('\n')[1] ?? '';
  }

  it.each([
    [
      'a parameter',
      PLACE.replace('how)', 'h¦ow)'),
      '(parameter) how: "overwrite" | "append" | "prepend"',
    ],
    [
      'a parameter where it is used',
      PLACE.replace('(text, how)\n', '(te¦xt, how)\n'),
      '(parameter) text: string | number',
    ],
    ['one with a type', 'action a(¦x: number[]) [ log(x) ]', '(parameter) x: number[]'],
    ['one that can be anything', 'action a(¦x) [ log(x) ]', '(parameter) x: any'],
    [
      'a list, by what is read of its items',
      CARDS.replace('cards)', 'ca¦rds)'),
      '(parameter) cards: { title?: string | number | boolean, more?: any }[]',
    ],
    [
      'a loop item',
      CARDS.replace('(c in', '(¦c in'),
      '(value) @@c: { title?: string | number | boolean, more?: any }',
    ],
    [
      'a field of it',
      CARDS.replace('@@c.title', '@@c.ti¦tle'),
      '(field) @@c.title: string | number | boolean',
    ],
    [
      'a constant',
      'const speed = "sl¦ow"\nconst sp¦eed2 = [1, 2]'.replace('sl¦ow', 'slow'),
      '(constant) @speed2: number[]',
    ],
    [
      'a constant where it is used',
      `const beat = 5\n${inEvent('log(@be¦at)')}`,
      '(constant) @beat: 5',
    ],
    [
      'a field of the operation data',
      inEvent('selectElement("#a") getElementDimensions() log($operationdata.dimensions.wi¦dth)'),
      '(field) $operationdata.dimensions.width: number',
    ],
    [
      'a parameter in the operation data',
      'action a(x) [ addClass($operationdata.¦x) addClass(x) ]',
      '(value) $operationdata.x: string',
    ],
    [
      'what the engine keeps',
      inEvent('for (i in [1]) { log(@@loop¦Index) }'),
      '(value) @@loopIndex: number',
    ],
  ])('%s', async (_what, marked, shown) => {
    expect(await hover(marked)).toBe(shown);
  });

  it('says that the type is not written there', async () => {
    const { document, position, textDocument } = await open(PLACE.replace('how)', 'h¦ow)'));
    const found = await Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument,
      position,
    });
    expect((found?.contents as MarkupContent | undefined)?.value).toContain(
      'From how `place` uses it'
    );
  });
});

describe('completion', () => {
  async function completions(marked: string): Promise<string[]> {
    const { document, position, textDocument } = await open(marked);
    const list = await Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument,
      position,
    });
    return (list?.items ?? []).map(({ label }) => label);
  }

  const DIMENSIONS = 'selectElement("#a") getElementDimensions()';

  it.each([
    [
      'after an item',
      inEvent('for (c in [{ title: "a", year: 1 }]) { log(@@c.¦) }'),
      ['title', 'year'],
    ],
    [
      'with the first letters',
      inEvent('for (c in [{ title: "a", year: 1 }]) { log(@@c.ti¦) }'),
      ['title', 'year'],
    ],
    [
      'a field of a field',
      inEvent('for (c in [{ size: { width: 1 } }]) { log(@@c.size.¦) }'),
      ['width'],
    ],
    [
      'a parameter with a type',
      'action a(card: { title: string, year?: number }) [ log($operationdata.card.¦) ]',
      ['title', 'year'],
    ],
    ['nothing for what is not known', inEvent('for (c in $globaldata.all) { log(@@c.¦) }'), []],
  ])('fields: %s', async (_what, marked, labels) => {
    expect(await completions(marked)).toEqual(labels);
  });

  it('the fields of what an operation gives, before the document is validated', async () => {
    expect(await completions(inEvent(`${DIMENSIONS} log($operationdata.dimensions.¦)`))).toContain(
      'width'
    );
  });

  it('global data, and its fields', async () => {
    const set = 'setData({ "$globaldata.user": { name: "x", age: 1 }, "$globaldata.score": 1 })';
    expect(await completions(inEvent(`${set} log($globaldata.¦)`))).toEqual(['user', 'score']);
    expect(await completions(inEvent(`${set} log($globaldata.user.¦)`))).toEqual(['name', 'age']);
  });

  it('the names in the operation data at that step', async () => {
    expect(await completions(inEvent(`log($operationdata.¦) ${DIMENSIONS}`))).toEqual([]);
    expect(await completions(inEvent(`${DIMENSIONS} log($operationdata.¦)`))).toEqual(
      expect.arrayContaining(['selectedElement', 'dimensions'])
    );
  });

  it.each([
    [
      'a value of a list',
      `${PLACE}\n${inEvent('place("x", ¦)')}`,
      ['overwrite', 'append', 'prepend'],
    ],
    [
      'the same in a string',
      `${PLACE}\n${inEvent('place("x", "a¦")')}`,
      ['overwrite', 'append', 'prepend'],
    ],
    ['a field of an item', `${CARDS}\n${inEvent('all([{ ¦ }])')}`, ['title', 'more']],
    ['without those that are there', `${CARDS}\n${inEvent('all([{ title: "x", ¦ }])')}`, ['more']],
    [
      'a value in a field',
      `action a(card: { size: "s" | "l" }) [ log(card) ]\n${inEvent('a({ size: ¦ })')}`,
      ['s', 'l'],
    ],
    [
      'a field that an operation takes',
      inEvent('selectElement("#a") validateForm({ name: { requ¦ } })'),
      ['required'],
    ],
  ])('in a call: %s', async (_what, marked, labels) => {
    expect(await completions(marked)).toEqual(expect.arrayContaining(labels));
  });
});

describe('Add type', () => {
  async function added(marked: string): Promise<string | undefined> {
    const { document, text, position, textDocument } = await open(marked);
    const actions = await Eligian.lsp.CodeActionProvider?.getCodeActions(document, {
      textDocument,
      range: { start: position, end: position },
      context: { diagnostics: [] },
    });
    const action = actions?.find(({ title }) => title.startsWith('Add type'));
    if (!action || !('edit' in action)) return undefined;
    const [edit] = action.edit?.changes?.[textDocument.uri] ?? [];
    const at = document.textDocument.offsetAt(edit.range.start);
    return `${text.slice(0, at)}${edit.newText}${text.slice(at)}`.split('\n')[0];
  }

  it.each([
    [
      'a fixed list',
      PLACE.replace('how)', 'h¦ow)'),
      'action place(text, how: "overwrite" | "append" | "prepend") [',
    ],
    [
      'the fields that are read',
      'action a(c¦ard) [ addClass($operationdata.card.name) ]',
      'action a(card: { name: string }) [ addClass($operationdata.card.name) ]',
    ],
  ])('%s', async (_what, marked, line) => {
    expect(await added(marked)).toBe(line);
  });

  it.each([
    ['one that has a type', 'action a(x¦: string) [ addClass(x) ]'],
    ['what can be anything', 'action a(x¦) [ log(x) ]'],
    ['a field that can be anything', CARDS.replace('cards)', 'ca¦rds)')],
    ['two uses that differ', 'action a(x¦) [ addClass(x) for (i in x) { log(@@i) } ]'],
  ])('not for %s', async (_what, marked) => {
    expect(await added(marked)).toBeUndefined();
  });
});

describe('hints', () => {
  const provider = Eligian.lsp.InlayHintProvider as EligianInlayHintProvider;
  async function hints(text: string): Promise<unknown[]> {
    const { document, textDocument } = await open(`${text}¦`);
    const range = { start: { line: 0, character: 0 }, end: { line: 99, character: 0 } };
    return (
      (await provider.getInlayHints(document, { textDocument, range }))?.map(h => h.label) ?? []
    );
  }

  it('the type after a parameter without one', async () => {
    expect(await hints('action a(x, y: string, z) [ addClass(x) log(y) log(z) ]')).toEqual([
      ': string',
    ]);
  });

  it('not when they are off', async () => {
    provider.applySettings({ parameterTypes: false });
    expect(await hints('action a(x) [ addClass(x) ]')).toEqual([]);
    provider.applySettings({});
  });
});
