/**
 * A misspelled action or operation name: the message of the one diagnostic it
 * gets, its suggestions, and the *Change to '…'* quick fix.
 */
import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CodeAction, Diagnostic } from 'vscode-languageserver-protocol';
import {
  createLibraryDocument,
  createTestContextWithMockFS,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const UNKNOWN_CODES: readonly unknown[] = ['unknown-action-in-timeline-event', 'unknown_operation'];

const HARE = `endable action hare(does: string) [
  selectElement("#stage")
  setElementContent(does)
] [ selectElement("#stage") ]`;

const timeline = (body: string) => `timeline "t" in "#stage" using raf { ${body} }`;

describe('misspelled action and operation names', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(async () => {
    ctx = createTestContextWithMockFS();
    await createLibraryDocument(
      ctx,
      `library animals
      private action hidden(does: string) [ log(does) ]
      action rabbit(does: string) [ hidden(does) ]
      action badger(does: string) [ log(does) ]`,
      'file:///unknown-call/animals.eligian'
    );
  });

  async function load(code: string) {
    const document: LangiumDocument = await ctx.parse(code, {
      documentUri: `file:///unknown-call/main-${++counter}.eligian`,
    });
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    expect(document.parseResult.parserErrors).toHaveLength(0);
    const unknown = (document.diagnostics ?? []).filter(d => UNKNOWN_CODES.includes(d.code));
    return { document, unknown };
  }

  const summary = (diagnostics: readonly Diagnostic[]) =>
    diagnostics.map(d => ({ code: d.code, message: messageText(d.message) }));

  async function fixes(document: LangiumDocument, diagnostic: Diagnostic): Promise<CodeAction[]> {
    const actions = (await ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(document, {
      textDocument: { uri: document.uri.toString() },
      range: diagnostic.range,
      context: { diagnostics: [diagnostic] },
    })) as CodeAction[];
    return actions.filter(action => action.title.startsWith('Change to'));
  }

  /** The document's text after `action`'s edit. */
  function applied(document: LangiumDocument, action: CodeAction): string {
    const [edit] = action.edit!.changes![document.uri.toString()];
    const text = document.textDocument.getText();
    return (
      text.slice(0, document.textDocument.offsetAt(edit.range.start)) +
      edit.newText +
      text.slice(document.textDocument.offsetAt(edit.range.end))
    );
  }

  it('a local action: one diagnostic, and the fix clears it', async () => {
    const { document, unknown } = await load(`${HARE}\n${timeline('at 10s..16s haer("runs")')}`);
    expect(summary(unknown)).toEqual([
      {
        code: 'unknown-action-in-timeline-event',
        message: 'Unknown action: haer. Did you mean: hare?',
      },
    ]);

    const actions = await fixes(document, unknown[0]);
    expect(actions.map(a => a.title)).toEqual(["Change to 'hare'"]);
    expect(actions[0].isPreferred).toBe(true);
    const fixed = applied(document, actions[0]);
    expect(fixed).toContain('at 10s..16s hare("runs")');
    expect((await load(fixed)).unknown).toEqual([]);
  });

  it('closest name first, one fix per suggestion', async () => {
    const { document, unknown } = await load(`
      action fadeOut() [ log("a") ]
      action fadeInto() [ log("b") ]
      action fadeIn() [ log("c") ]
      ${timeline('at 0s..1s fadeInt()')}`);
    expect(summary(unknown).map(d => d.message)).toEqual([
      'Unknown action: fadeInt. Did you mean: fadeInto, fadeIn, fadeOut?',
    ]);
    const actions = await fixes(document, unknown[0]);
    expect(actions.map(a => [a.title, a.isPreferred])).toEqual([
      ["Change to 'fadeInto'", true],
      ["Change to 'fadeIn'", false],
      ["Change to 'fadeOut'", false],
    ]);
  });

  it('an imported action, by its alias when it has one', async () => {
    const { document, unknown } = await load(`
      import { rabbit, badger as mole } from "./animals.eligian"
      ${timeline('at 0s..1s rabit("runs") at 1s..2s mloe("digs") at 2s..3s bagder("digs")')}`);
    expect(summary(unknown).map(d => d.message)).toEqual([
      'Unknown action: rabit. Did you mean: rabbit?',
      'Unknown action: mloe. Did you mean: mole?',
      'Unknown action: bagder. Define this action before using it in timeline events.',
    ]);
    const [action] = await fixes(document, unknown[0]);
    expect(applied(document, action)).toContain('at 0s..1s rabbit("runs")');
  });

  it("a library's private action is not suggested to a program that imports the library", async () => {
    const { document, unknown } = await load(`
      import { rabbit } from "./animals.eligian"
      ${timeline('at 0s..1s hiden("runs")')}`);
    expect(summary(unknown).map(d => d.message)).toEqual([
      'Unknown action: hiden. Define this action before using it in timeline events.',
    ]);
    expect(await fixes(document, unknown[0])).toEqual([]);
  });

  it('a private action is suggested inside its own library', async () => {
    const { document, unknown } = await load(`library birds
      private action flutter(does: string) [ log(does) ]
      action robin(does: string) [ fluter(does) ]`);
    expect(summary(unknown)).toEqual([
      {
        code: 'unknown_operation',
        message: 'Unknown operation: "fluter". Did you mean: flutter?',
      },
    ]);
    const [action] = await fixes(document, unknown[0]);
    expect(applied(document, action)).toContain('[ flutter(does) ]');
  });

  it('no close match: no suggestion and no fix', async () => {
    const { document, unknown } = await load(`${HARE}\n${timeline('at 0s..1s elephant("runs")')}`);
    expect(summary(unknown)).toEqual([
      {
        code: 'unknown-action-in-timeline-event',
        message: 'Unknown action: elephant. Define this action before using it in timeline events.',
      },
    ]);
    expect(unknown[0].data).toMatchObject({ suggestions: [] });
    expect(await fixes(document, unknown[0])).toEqual([]);
  });

  it.each([
    ['for', 'at 0s..1s for (i in ["a"]) { haer(@@i) }', 'unknown-action-in-timeline-event'],
    ['if', 'at 0s..1s if (true) { haer("a") }', 'unknown-action-in-timeline-event'],
    ['inline block', 'at 0s..1s [ haer("a") ]', 'unknown_operation'],
    ['sequence', 'sequence { haer("a") for 2s }', 'unknown-action-in-timeline-event'],
    ['stagger', 'stagger 200ms ["a"] with haer() for 1s', 'unknown-action-in-timeline-event'],
    ['on enter', 'at 0s..1s hare("a") on enter [ haer("a") ]', 'unknown_operation'],
  ])('one diagnostic that suggests the action: %s', async (_name, body, code) => {
    const { document, unknown } = await load(`${HARE}\n${timeline(body)}`);
    expect(unknown.map(d => d.code)).toEqual([code]);
    expect(messageText(unknown[0].message)).toContain('Did you mean: hare?');
    expect((await fixes(document, unknown[0])).map(a => a.title)).toEqual(["Change to 'hare'"]);
  });

  it('a misspelled operation is suggested in a block, not as a timeline event', async () => {
    const { unknown } = await load(timeline('at 0s..1s [ adClass("x") ] at 1s..2s adClass("x")'));
    expect(summary(unknown).map(d => d.message)).toEqual([
      'Unknown operation: "adClass". Did you mean: addClass?',
      'Unknown action: adClass. Define this action before using it in timeline events.',
    ]);
  });

  it.each([
    ['sequence', 'sequence { log("a") for 2s }', 1],
    ['stagger', 'stagger 200ms ["a"] with log() for 1s', 1],
    ['their blocks', 'sequence { for 2s [ log("a") ] } stagger 1s ["a"] for 1s [ log("a") ]', 0],
  ])('an operation as the call of an event is an error: %s', async (_name, body, count) => {
    const { document } = await load(timeline(body));
    const codes = (document.diagnostics ?? []).map(({ code }) => code);
    expect(codes.filter(code => code === 'operation-in-timeline-event')).toHaveLength(count);
    expect(codes).not.toContain('syntax-error');
  });

  it('the action that contains the call is not suggested', async () => {
    const { unknown } = await load(`
      action gallop() [ galop() ]
      ${timeline('at 0s..1s gallop()')}`);
    expect(unknown).toHaveLength(1);
    expect(messageText(unknown[0].message)).not.toContain('gallop');
  });
});
