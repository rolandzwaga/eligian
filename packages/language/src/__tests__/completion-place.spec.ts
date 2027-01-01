/** What completion offers at a place: what is around the cursor, not what ended before it. */
import { describe, expect, it } from 'vitest';
import { createTestContext } from './test-helpers.js';

const ctx = createTestContext();
let counter = 0;

/** The labels at `<|>`, and what each one inserts. */
async function offeredAt(code: string): Promise<Map<string, string>> {
  const offset = code.indexOf('<|>');
  const document = await ctx.parse(code.replace('<|>', ''), {
    documentUri: `file:///test/place-${counter++}.eligian`,
  });
  await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: false });
  const list = await ctx.services.Eligian.lsp.CompletionProvider!.getCompletion(document, {
    textDocument: { uri: document.uri.toString() },
    position: document.textDocument.positionAt(offset),
  });
  return new Map(
    (list?.items ?? []).map(item => [
      item.label,
      item.textEdit?.newText ?? item.insertText ?? item.label,
    ])
  );
}

const LOG = 'log (operation)';
const inTimeline = (body: string) => `timeline "t" in "#s" using raf {\n${body}\n}`;
const inAction = (body: string) => `action a(l: array, tag: string) [\n${body}\n]`;

describe('behind something that is closed (F013)', () => {
  it.each([
    ['an action', `${inAction('log("x")')}\n<|>\n`],
    ['an endable action', 'endable action h() [ log("x") ] [ log("y") ]\n<|>\n'],
    ['an event action', 'on event "x" action h() [ log("x") ]\n<|>\n'],
    ['`on enter`', inTimeline('on enter [ log("x") ]\n<|>')],
    ['an event', inTimeline('at 0s..1s [ log("x") ]\n<|>')],
    ['`init`', 'init [ log("x") ]\n<|>\n'],
  ])('no operations after %s', async (_what, code) => {
    const offered = await offeredAt(code);
    expect([...offered.keys()]).not.toContain(LOG);
    expect(offered.size).toBeGreaterThan(5);
  });

  it.each([
    ['a call', 'log("x")\n<|>'],
    ['a loop', 'for (i in l) { log("x") }\n<|>'],
    ['an interaction', 'on click "#a" run a(l, tag)\n<|>'],
  ])('a statement after %s', async (_what, body) => {
    const labels = [...(await offeredAt(inAction(body))).keys()];
    expect(labels).toContain(LOG);
    expect(labels.filter(label => /^(@@|break|continue)/.test(label))).toEqual([]);
  });

  it('a list that is not closed yet is still around the cursor', async () => {
    expect((await offeredAt('action a() [ log("x") <|>')).has(LOG)).toBe(true);
    expect((await offeredAt(inAction('for (i in l) { log("x") <|> }'))).has('break')).toBe(true);
  });
});

it.each([
  ['the name of an action', 'action <|>() [ ]'],
  ['its parameters', 'action f(<|>) [ ]'],
  ['the name of a constant', 'const <|> = 1'],
])('no operations and no `key` for %s (F005)', async (_what, code) => {
  const offered = await offeredAt(code);
  expect([...offered.keys()]).not.toContain(LOG);
  expect([...offered.keys()]).not.toContain('key');
});

it('`key` only after `on`', async () => {
  expect((await offeredAt(inAction('on <|>'))).has('key')).toBe(true);
});

describe('names after `@@` (F015)', () => {
  it.each([
    [
      'in a stagger',
      inTimeline('stagger 200ms ["#a"] for 1s [ log(@@<|>) ]'),
      ['item', 'currentItem', 'loopIndex', 'loopLength', 'bySeek'],
      ['loopEndIndex'],
    ],
    [
      'in a loop inside a loop',
      inAction('for (x in l) { for (y in l) { log(@@<|>) } }'),
      ['x', 'y', 'loopIndex', 'loopEndIndex'],
      ['item'],
    ],
    ['outside a loop', inAction('log(@@<|>)'), ['whenEvaluation'], ['item', 'loopIndex']],
  ])('%s', async (_where, code, there, absent) => {
    const offered = [...(await offeredAt(code)).keys()];
    expect(offered).toEqual(expect.arrayContaining(there));
    expect(offered.filter(name => absent.includes(name))).toEqual([]);
  });
});

describe('createElement with an argument that is not a string (F016)', () => {
  it.each(['{ type: <|>}', '{ type: <|> }', '{ type: <|>, id: "x" }', '{ id: "x", type:<|>}'])(
    'the values at %s',
    async attributes => {
      const offered = await offeredAt(inAction(`createElement("input", "", ${attributes})`));
      expect(offered.get('checkbox')).toBe('"checkbox"');
      expect([...offered.keys()]).toContain('tag');
      expect([...offered.keys()]).not.toContain('accesskey');
    }
  );

  it.each(['<|>', 'ta<|>'])('elements and parameters at createElement(%s)', async argument => {
    const offered = await offeredAt(inAction(`createElement(${argument})`));
    expect(offered.get('table')).toBe('"table"');
    expect([...offered.keys()]).toContain('tag');
  });

  it('the attributes `list` and `form` (F107)', async () => {
    const offered = await offeredAt(inAction('createElement("input", "", { <|> })'));
    expect([...offered.keys()]).toContain('list');
    expect([...offered.keys()]).toContain('form');
  });
});
