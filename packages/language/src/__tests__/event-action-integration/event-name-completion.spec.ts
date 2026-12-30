/**
 * Completion in the header of an event action (Feature 030): event names after `on event`,
 * topics after `topic`, in and outside a string.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { InsertTextFormat, type TextEdit } from 'vscode-languageserver-protocol';
import { TIMELINE_EVENTS } from '../../completion/metadata/timeline-events.generated.js';
import { createTestContext, type TestContext } from '../test-helpers.js';

const CURSOR = '<|>';
const HANDLER = 'action handler() [ log("x") ]';
const SKELETON =
  'on event "language-change" action handleLanguageChange(language: string) [\n\t$0\n]';

describe('completion in the header of an event action', () => {
  let ctx: TestContext;
  beforeAll(() => {
    ctx = createTestContext();
  });

  async function completeAt(source: string) {
    const document = await ctx.parse(source.replace(CURSOR, ''));
    const text = document.textDocument.getText();
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument: { uri: document.uri.toString() },
      position: document.textDocument.positionAt(source.indexOf(CURSOR)),
    });
    const items = list?.items ?? [];
    const apply = (label: string): string | undefined => {
      const edit = items.find(item => item.label === label)?.textEdit as TextEdit | undefined;
      if (!edit) return undefined;
      const { start, end } = edit.range;
      const at = (position: typeof start) => document.textDocument.offsetAt(position);
      return text.slice(0, at(start)) + edit.newText + text.slice(at(end));
    };
    return { items, apply };
  }

  it.each([
    'on event <|>',
    'on event    <|>',
    'on event lang<|>',
    'on event "<|>',
    'on event "<|>"',
    'on event "lang<|>"',
    'on event "<|>language-start"',
    `on event "<|>"\n\n${HANDLER}`,
  ])('an event action is written: %s', async source => {
    const { items, apply } = await completeAt(source);
    expect(items.map(({ label }) => label).sort()).toEqual(TIMELINE_EVENTS.map(e => e.name).sort());
    expect(apply('language-change')?.replace(/ {2,}/, ' ').replace(`\n\n${HANDLER}`, '')).toBe(
      SKELETON
    );
  });

  it('describes each event', async () => {
    const { items } = await completeAt('on event "<|>"');
    for (const { insertTextFormat, documentation, sortText } of items) {
      expect(insertTextFormat).toBe(InsertTextFormat.Snippet);
      expect(documentation).toBeTruthy();
      expect(sortText).toMatch(/^0_/);
    }
    expect(items.find(({ label }) => label === 'language-change')).toMatchObject({
      detail: 'Generate action: handleLanguageChange',
      documentation: expect.stringContaining('Category:'),
      filterText: '"language-change"',
    });
  });

  it.each([
    [`on event "<|>" ${HANDLER}`, `on event "language-change" ${HANDLER}`],
    [`on event "time<|>line-play" ${HANDLER}`, `on event "language-change" ${HANDLER}`],
    [`on event <|> ${HANDLER}`, `on event "language-change" ${HANDLER}`],
    [
      `on event "a<|>"\n  topic "b" ${HANDLER}`,
      `on event "language-change"\n  topic "b" ${HANDLER}`,
    ],
  ])('an event action that is there keeps the rest: %s', async (source, expected) => {
    expect((await completeAt(source)).apply('language-change')).toBe(expected);
  });

  it.each([
    [`on event "a" topic "<|>" ${HANDLER}`, `on event "a" topic "navigation" ${HANDLER}`],
    [`on event "a" topic "na<|>" ${HANDLER}`, `on event "a" topic "navigation" ${HANDLER}`],
    ['on event "a" topic <|>', 'on event "a" topic "navigation"'],
  ])('a topic: %s', async (source, expected) => {
    const { items, apply } = await completeAt(source);
    expect(items.some(({ label }) => label === 'language-change')).toBe(false);
    expect(apply('navigation')).toBe(expected);
  });

  it.each([
    'on event "timeline-play" action handler() [\n  setElementContent("hel<|>lo")\n]',
    'on event "timeline-play" action handler() [ setElementContent("<|>") ]',
    'on event "timeline-play" action handler() [\n  setElementContent("on event <|>")\n]',
    'on event "timeline-play"<|> action handler() [ selectElement("#a") ]',
    'on event "timeline-play" <|>',
    'on event "timeline-play" action <|>',
    'on <|>event',
  ])('no event names: %s', async source => {
    const { items } = await completeAt(source);
    expect(items.some(({ label }) => label === 'timeline-play')).toBe(false);
  });
});
