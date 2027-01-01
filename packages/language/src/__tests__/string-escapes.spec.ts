/** The escapes of a string (LANGUAGE_SPEC 2.3, F004), and `toggle` as an event (F006). */
import { AstUtils } from 'langium';
import { expect, it } from 'vitest';
import { isInteractionStatement, isStringLiteral } from '../generated/ast.js';
import { createTestContext } from './test-helpers.js';

const ctx = createTestContext();

const nodesOf = async (code: string) => {
  const document = await ctx.parse(code);
  expect(document.parseResult.parserErrors).toEqual([]);
  return AstUtils.streamAst(document.parseResult.value).toArray();
};

it.each([
  [String.raw`caf\u00e9 \x41`, 'café A'],
  [String.raw`\u{1f600} \ud83d\ude00`, '😀 😀'],
  [String.raw`one\ntwo\t\"\'\\`, 'one\ntwo\t"\'\\'],
  // An escaped backslash, and a backslash by its code, start no escape
  [String.raw`\\u0041 \x5cn`, String.raw`\u0041 \n`],
  // Not complete, or no character: the backslash goes, as for every other character
  [String.raw`\u12 \xg1 \u{110000}`, 'u12 xg1 u{110000}'],
])('%s', async (source, value) => {
  const nodes = await nodesOf(`const a = "${source}"`);
  expect(nodes.find(isStringLiteral)?.value).toBe(value);
});

it('`on toggle "#details"` is an interaction', async () => {
  const nodes = await nodesOf(
    'timeline "t" in "#s" using raf { on enter [ on toggle "#details" toggle ] }'
  );
  expect(nodes.find(isInteractionStatement)).toMatchObject({ event: 'toggle', verb: 'toggle' });
});
