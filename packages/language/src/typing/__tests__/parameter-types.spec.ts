/** What a call gives an action, against what the action does with it (spec 070, phase 2). */
import { describe, expect, test } from 'vitest';
import type { CodeAction } from 'vscode-languageserver-protocol';
import { createTestContext, DiagnosticSeverity } from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const ctx = createTestContext();

const PLACE = 'action place(text, mode) [ selectElement("#a") setElementContent(text, mode) ]\n';

async function check(statements: string, body = 'at 0s..1s [ ] [ ]') {
  const { document, diagnostics } = await ctx.parseAndValidate(
    `${statements}\ntimeline "t" in "#stage" using raf { ${body} }`
  );
  const found = diagnostics.filter(({ code }) => code === 'parameter_type');
  const text = document.textDocument;
  return {
    document,
    found,
    list: found.map(
      ({ severity, message, range }) =>
        `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'} ${text.getText(range)}: ${messageText(message)}`
    ),
  };
}

describe('a parameter without an annotation', () => {
  test('has the type of what the action gives it to; the message names the operation', async () => {
    const { list } = await check(PLACE, 'at 0s..1s place("x", "apend")');
    expect(list).toEqual([
      `error "apend": Parameter 'mode' of action 'place' gets "apend", but 'insertionType' of 'setElementContent' expects one of: overwrite, append, prepend. Did you mean: append?`,
    ]);
  });

  test('also through another action', async () => {
    const { list } = await check(
      `${PLACE}action outer(mode) [ place("x", mode) ]`,
      'at 0s..1s outer("apend")'
    );
    expect(list).toEqual([expect.stringMatching(/'mode' of action 'outer'.*setElementContent/)]);
  });

  test('a value that the operation converts is a warning', async () => {
    const mark = 'action mark(name) [ selectElement("#a") addClass(name) ]';
    expect((await check(mark, 'at 0s..1s mark(5)')).list).toEqual([
      "warning 5: Parameter 'name' of action 'mark' gets 5, but 'className' of 'addClass' expects string",
    ]);
  });

  test.each([
    ['a fitting value', `${PLACE}`, 'place("x", "append")'],
    ['null leaves it out', `${PLACE}`, 'place("x", null)'],
    ['what is only known while playing', `${PLACE}`, 'place("x", $globaldata.mode)'],
    [
      'a use under a condition on a parameter',
      'action f(text, mode) [ if (mode != "none") { selectElement("#a") setElementContent(text, mode) } ]',
      'f("x", "none")',
    ],
    [
      'a use after the action wrote the value itself',
      'action f(mode) [ selectElement("#a") setOperationData({ mode: "append" }) setElementContent("x", mode) ]',
      'f("apend")',
    ],
  ])('%s is no finding', async (_what, statements, call) => {
    expect((await check(statements, `at 0s..1s ${call}`)).list).toEqual([]);
  });

  test('a loop over a parameter asks for a list', async () => {
    const all = 'action all(items) [ for (i in items) { log(@@i) } ]';
    expect((await check(all, 'at 0s..1s all(5)')).list).toEqual([
      "error 5: Parameter 'items' of action 'all' gets 5, but the 'for' that goes through it expects array",
    ]);
    expect((await check(all, 'at 0s..1s all([1, 2])')).list).toEqual([]);
  });

  test('two uses that contradict each other: the one that fails is named', async () => {
    const both = 'action both(x) [ selectElement("#a") addClass(x) broadcastEvent(x, "e") ]';
    expect((await check(both, 'at 0s..1s both("x")')).list).toEqual([
      expect.stringContaining("'eventArgs' of 'broadcastEvent' expects array"),
    ]);
  });
});

describe('a parameter with an annotation', () => {
  test('is also checked against its uses', async () => {
    const typed = 'action place(mode: string) [ selectElement("#a") setElementContent("x", mode) ]';
    const { list } = await check(typed, 'at 0s..1s [ place("apend") place(5) ] [ ]');
    expect(list).toEqual([
      expect.stringMatching(/^error "apend": .*Did you mean: append\?$/),
      expect.stringMatching(/^error 5: .* expects string; got 5$/),
    ]);
  });

  test('that contradicts a use is a finding in the action only', async () => {
    const { list } = await check(
      'action f(name: number) [ selectElement("#a") addClass(name) ]',
      'at 0s..1s f(5)'
    );
    expect(list).toEqual([
      "warning name: Parameter 'className' of 'addClass' expects string; got a value of type number",
    ]);
  });
});

describe('the calls', () => {
  test('stagger: the items go to the first parameter', async () => {
    const { list } = await check(
      `const MODES = ["append", "first"]\naction put(mode, n) [ selectElement("#a") setElementContent("x", mode) ]`,
      `stagger 100ms ["append", "apend"] with put(1) for 1s
       stagger 100ms @MODES with put(1) for 1s`
    );
    expect(list).toEqual([
      expect.stringMatching(/^error "apend": .*Did you mean: append\?$/),
      expect.stringMatching(/^error @MODES: .*gets "first"/),
    ]);
  });

  test('run, in an interaction', async () => {
    const { list } = await check(PLACE, 'on enter [ on click "#b" run place("x", "apend") ]');
    expect(list).toHaveLength(1);
  });

  test('the parameters of a controller', async () => {
    const { list } = await check(
      'action label(key) [ selectElement("#a") addController("LabelController", key) ]',
      'at 0s..1s label(5)'
    );
    expect(list).toEqual([expect.stringContaining("of 'LabelController' expects string")]);
  });
});

test('the setting `types` turns off the warnings, not the errors', async () => {
  const settings = ctx.services.Eligian.validation.Settings;
  const statements = `${PLACE}action mark(name) [ selectElement("#a") addClass(name) ]`;
  settings.types = false;
  try {
    const { list } = await check(statements, 'at 0s..1s [ mark(5) place("x", "apend") ] [ ]');
    expect(list).toEqual([expect.stringMatching(/^error "apend"/)]);
  } finally {
    settings.types = true;
  }
});

test("offers 'Change to …' for a text that is not in the list", async () => {
  const { document, found } = await check(PLACE, 'at 0s..1s place("x", "apend")');
  const actions = (await ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(document, {
    textDocument: { uri: document.uri.toString() },
    range: found[0].range,
    context: { diagnostics: found },
  })) as CodeAction[];
  const change = actions.find(({ title }) => title === "Change to 'append'");
  const [edit] = change!.edit!.changes![document.uri.toString()];
  expect(document.textDocument.getText(edit.range)).toBe('apend');
});
