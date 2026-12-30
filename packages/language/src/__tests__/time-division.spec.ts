/** A time has one evaluator: what the compiler refuses, the editor reports at the same place. */
import { Effect } from 'effect';
import { beforeAll, describe, expect, it } from 'vitest';
import { compile } from '../compiler/pipeline.js';
import { messageText } from '../utils/diagnostic-message.js';
import { TIME_DIVISION_BY_ZERO_MESSAGE } from '../utils/time-constants.js';
import { createTestContext, type TestContext } from './test-helpers.js';

const timeline = (body: string, header = '') =>
  `const none = 0
const later = 5s / 0
timeline "t" in "main" using raf ${header} { ${body} }`;

describe('a time that is divided by zero', () => {
  let ctx: TestContext;
  beforeAll(() => {
    ctx = createTestContext();
  });

  it.each([
    ['an end', timeline('at 2s..4s / 0 [ log("a") ]')],
    ['a length', timeline('at 2s for 4s / 0 [ log("a") ]')],
    ['a constant', timeline('at 2s for 4s / @none [ log("a") ]')],
    ['a sum', timeline('at 2s for 4s / (1s - 1s) [ log("a") ]')],
    ['a sequence', timeline('sequence { for 1s / 0 [ log("a") ] }')],
    ['a stagger', timeline('stagger 1s / 0 ["a"] for 1s [ log("a") ]')],
    ['the header', timeline('at 0s..2s [ log("a") ]', 'duration 4s / 0')],
    ['a mark', timeline('mark m at 1s / 0 at 0s..2s [ log("a") ]'), 'mark-time-unknown'],
  ])(
    'in %s is an error, once, in the editor and in the compiler',
    async (_name, source, code = 'invalid_time_constant') => {
      const { errors } = await ctx.parseAndValidate(source);
      expect(errors.map(({ code }) => code)).toEqual([code]);
      const failure = await Effect.runPromise(Effect.flip(compile(source)));
      expect(failure).toMatchObject({ message: messageText(errors[0].message) });
    }
  );

  it('by a label at 0 is an error of the compiler', async () => {
    const source = timeline('at 0s..2s as zero [ log("a") ] at 2s for 4s / zero [ log("b") ]');
    const failure = await Effect.runPromise(Effect.flip(compile(source)));
    expect(failure).toMatchObject({ message: TIME_DIVISION_BY_ZERO_MESSAGE });
  });
});
