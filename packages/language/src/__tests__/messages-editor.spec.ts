/** Editor support for messages between presentations (spec 067). */
import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompletionItem } from 'vscode-languageserver';
import { formatSource } from '../lsp/format-source.js';
import {
  createTestContextWithMockFS,
  hoverContentsText,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const QUIZ = `library quiz

/** An answer to the question on the screen */
message vote(answer: string, sure: boolean)
message question(index: number) kept
action tell() [ send question(1) ]
`;

describe('messages in the editor (spec 067)', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  /** The program (with `|` at the cursor) and the library next to it. */
  const load = async (source: string) => {
    counter += 1;
    const dir = `file:///messages-editor-${counter}`;
    const documents = await setupDocuments(ctx, [
      { uri: `${dir}/quiz.eligian`, content: QUIZ },
      { uri: `${dir}/main.eligian`, content: source.replace('|', '') },
    ]);
    const main = documents.get(`${dir}/main.eligian`)!;
    return {
      main,
      quiz: documents.get(`${dir}/quiz.eligian`)!,
      at: {
        textDocument: { uri: main.uri.toString() },
        position: main.textDocument.positionAt(source.indexOf('|')),
      },
    };
  };

  const program = (body: string) =>
    `import { vote as answer, question } from "./quiz.eligian"\nchannel "night"\n${body}\n`;
  const lsp = () => ctx.services.Eligian.lsp;

  it.each([
    ['at its call', program('action a() [ send ans|wer("A", true) ]')],
    ['at its handler', program('on message ans|wer action a() [ selectElement("div") ]')],
    ['at its import', 'import { vo|te } from "./quiz.eligian"'],
  ])('hover %s', async (_, source) => {
    const { main, at } = await load(source);
    const hover = await lsp().HoverProvider!.getHoverContent(main, at);
    const text = hoverContentsText(hover!.contents);
    expect(text).toContain('`vote(answer: string, sure: boolean)`');
    expect(text).toContain('An answer to the question on the screen');
  });

  const complete = async (source: string): Promise<CompletionItem[]> => {
    const { main, at } = await load(source);
    return (await lsp().CompletionProvider!.getCompletion(main, at))?.items ?? [];
  };

  it('completes messages after send, with their arguments', async () => {
    const items = await complete(program('action a() [ send | ]'));
    expect(items.map(({ label, detail }) => [label, detail])).toEqual([
      ['answer', 'answer(answer: string, sure: boolean)'],
      ['question', 'question(index: number) kept'],
    ]);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a snippet
    expect(items[0].textEdit?.newText).toBe('answer(${1:answer}, ${2:sure})');
    const [there] = await complete(program('action a() [ send an|("A", true) ]'));
    expect(there.textEdit?.newText).toBe('answer');
  });

  it('completes a handler after on message', async () => {
    const [item] = await complete(program('on message |'));
    expect(item.textEdit?.newText).toBe(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a snippet
      'answer action ${1:onAnswer}(${2:answer}, ${3:sure}) [\n  $0\n]'
    );
  });

  it('offers the keywords, and not in a comment', async () => {
    const labels = async (source: string) => (await complete(source)).map(({ label }) => label);
    expect(await labels(program('|'))).toEqual(expect.arrayContaining(['message', 'channel']));
    expect(await labels(program('action a() [ | ]'))).toContain('send');
    expect(await labels(program('// send |'))).not.toContain('question');
  });

  it('goes to the definition in the library, and renames it there and here', async () => {
    const { main, quiz, at } = await load(program('action a() [ send ques|tion(1) ]'));
    const [link] = (await lsp().DefinitionProvider!.getDefinition(main, at)) ?? [];
    expect(link.targetUri).toBe(quiz.uri.toString());
    expect(quiz.textDocument.getText(link.targetSelectionRange)).toBe('question');

    const edit = await lsp().RenameProvider!.rename(main, { ...at, newName: 'slide' });
    const count = (document: LangiumDocument) => edit?.changes?.[document.uri.toString()]?.length;
    expect([count(quiz), count(main)]).toEqual([2, 2]);
  });

  it('shows the parameters while typing', async () => {
    const { main, at } = await load(program('action a() [ send answer("A", | ]'));
    const help = await lsp().SignatureHelp!.provideSignatureHelp(main, at);
    expect(help?.signatures[0].label).toBe('vote(answer: string, sure: boolean)');
    expect(help?.activeParameter).toBe(1);
  });

  it('lists them in the outline', async () => {
    const { main, quiz, at } = await load(
      program('message hi\non message question action q() [ selectElement("div") ]|')
    );
    const outline = async (document: LangiumDocument) =>
      ((await lsp().DocumentSymbolProvider!.getSymbols(document, at)) ?? []).map(
        ({ name, detail }) => [name, detail]
      );
    expect(await outline(main)).toEqual([
      ['hi', 'message()'],
      ['q', 'on message question'],
    ]);
    expect(await outline(quiz)).toEqual([
      ['vote', 'message(answer: string, sure: boolean)'],
      ['question', 'message(index: number) kept'],
      ['tell', 'action()'],
    ]);
  });

  it('formats', async () => {
    const source = `channel   "night"
message   vote (answer :string,sure:boolean )   kept
message hi

action a() [
send   vote ( "A",true )
  on click "div"   send   hi( )
]

on   message   vote  action   b(x) [ selectElement("div") ]
`;
    expect((await formatSource(source)).text).toBe(`channel "night"
message vote(answer: string, sure: boolean) kept
message hi

action a() [
  send vote("A", true)
  on click "div" send hi()
]

on message vote action b(x) [ selectElement("div") ]
`);
  });
});
