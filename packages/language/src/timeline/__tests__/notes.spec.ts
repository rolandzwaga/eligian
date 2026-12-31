/** Notes for the speaker (spec 067, phase 4): `note "Ask who has used it" at 39s`. */
import { Effect } from 'effect';
import { expectCompletion } from 'langium/test';
import { beforeAll, describe, expect, test } from 'vitest';
import type { CompletionList } from 'vscode-languageserver-protocol';
import {
  createTestContext,
  DiagnosticSeverity,
  hoverContentsText,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { transformAST } from '../../compiler/ast-transformer.js';
import { buildEligianMap } from '../../compiler/eligian-map.js';
import { timelineGantt } from '../../lsp/timeline-gantt.js';
import { messageText } from '../../utils/diagnostic-message.js';

const EVENT = '[ selectElement("#a") ]';

describe('notes for the speaker', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const parse = async (body: string, header = 'using raf') => {
    const { diagnostics, program, document } = await ctx.parseAndValidate(
      `const beat = 7s\ntimeline "t" in "#stage" ${header} {\n${body}\n}`
    );
    expect(document.parseResult.parserErrors.map(e => e.message)).toEqual([]);
    const errors = diagnostics
      .filter(d => d.severity === DiagnosticSeverity.Error)
      .map(e => `${e.code}: ${messageText(e.message)}`)
      .filter(text => !text.includes('Unknown CSS'));
    return { errors, program, document };
  };

  test('are in the Eligian map only, and change no time', async () => {
    const compile = async (notes: readonly string[]) => {
      const [first = '', second = '', third = '', last = ''] = notes;
      const { errors, program } = await parse(`
  ${first}
  at 0s..10s as intro ${EVENT}
  ${second}
  mark later at 12s
  ${third}
  at +2s..+4s ${EVENT}
  ${last}`);
      expect(errors).toEqual([]);
      return Effect.runPromise(transformAST(program));
    };
    const ir = await compile([
      'note "Hello" at 0s',
      'note "Say \\"hi\\"" at intro.end - 1s',
      'note "Relative" at +1s',
      'note "Constant" at @beat',
    ]);
    const { notes } = buildEligianMap(ir);
    expect(notes?.map(({ text, timelineUri, position }) => [text, timelineUri, position])).toEqual([
      ['Hello', 't', 0],
      ['Say "hi"', 't', 9],
      ['Relative', 't', 11],
      ['Constant', 't', 7],
    ]);
    expect(notes?.[0].location).toMatchObject({ line: 4 });
    expect(JSON.stringify(ir.config)).not.toMatch(/Hello|Relative|Constant/);

    const plain = await compile([]);
    expect(buildEligianMap(plain).notes).toBeUndefined();
    const times = ({ config }: typeof ir) =>
      config.timelines.map(({ duration, timelineActions }) => [
        duration,
        timelineActions.map(action => action.duration),
      ]);
    expect(times(ir)).toEqual(times(plain));
  });

  test.each([
    ['note "x" at 20s', 'note-time-out-of-range: This note at 20s lies outside timeline "t"'],
    ['note "x" at 0s - 1s', 'note-time-out-of-range: This note at -1s lies before the start'],
    ['note "x" at 1s / 0', 'note-time-unknown: The time of this note is not known'],
  ])('%s is an error', async (note, message) => {
    const { errors } = await parse(`at 0s..10s ${EVENT}\n${note}`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(message);
  });

  test('a name that does not exist is reported once', async () => {
    const { errors } = await parse(`at 0s..10s ${EVENT}\nnote "x" at nowhere`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("named 'nowhere'");
  });

  test('`note` is still a name', async () => {
    const { diagnostics, document } = await ctx.parseAndValidate(`
action note(note: string) [ selectElement(note) ]
timeline "t" in "#stage" using raf {
  at 0s..1s note("#a")
  note "x" at 0s
  at 1s..2s as note note("#b")
}`);
    expect(document.parseResult.parserErrors).toEqual([]);
    expect(diagnostics.filter(d => !messageText(d.message).startsWith('Unknown CSS'))).toEqual([]);
  });

  test('has an outline entry, a hover, a time hint and is completed', async () => {
    const { document } = await parse(`at 0s..10s as intro ${EVENT}\nnote "Ask" at intro.end - 1s`);
    const { lsp } = ctx.services.Eligian;
    const textDocument = { uri: document.uri.toString() };
    const symbols = await lsp.DocumentSymbolProvider!.getSymbols(document, { textDocument });
    const timeline = symbols.find(({ name }) => name.startsWith('timeline'));
    expect(timeline?.children?.map(({ name, detail }) => [name, detail])).toContainEqual([
      'note "Ask"',
      '9s',
    ]);

    const at = document.textDocument.getText().indexOf('note "Ask"');
    const position = document.textDocument.positionAt(at + 1);
    const hover = await lsp.HoverProvider!.getHoverContent(document, { textDocument, position });
    expect(hoverContentsText(hover!.contents)).toContain('**Time:** 9s');

    const hints = await lsp.InlayHintProvider!.getInlayHints(document, {
      textDocument,
      range: { start: { line: 0, character: 0 }, end: { line: 9, character: 0 } },
    });
    expect(hints?.map(({ label }) => label)).toContain('‹9s›');

    await expectCompletion(ctx.services.Eligian)({
      text: `timeline "t" in "#stage" using raf {\n  at 0s..1s ${EVENT}\n  <|>\n}`,
      index: 0,
      assert: (list: CompletionList) =>
        expect(list.items.map(({ label }) => label)).toContain('note'),
    });
  });

  test('an open range gets no end by dragging when a note counts from it', async () => {
    const closable = async (time: string) => {
      const { program } = await parse(
        `at 1s.. ${EVENT}\nnote "x" at ${time}`,
        'using raf duration 9s'
      );
      return timelineGantt(program)[0].bars[0];
    };
    expect(await closable('+1s')).not.toEqual(await closable('2s'));
  });
});
