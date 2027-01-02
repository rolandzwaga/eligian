/**
 * Unary `!` transformation tests
 *
 * Audit 2026-10-22 (high): `!` was applied with JS semantics to the
 * *transformed* operand. A runtime reference transforms to a property-chain
 * string such as `$operationdata.flag`, so `!flag` silently constant-folded to
 * `false` for every input. `!` must fold only compile-time constants; negating a
 * runtime value outside an if/when condition is a compile error.
 */

import { Effect } from 'effect';
import { beforeAll, describe, expect, test } from 'vitest';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';
import { transformAST } from '../ast-transformer.js';

describe('Unary negation (!) in expressions', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const actionWith = (params: string, body: string) => `
    const ON = true

    action ff(${params}) [
      selectElement("#a")
      ${body}
    ]

    timeline "t" in "#root" using raf {}
  `;

  async function setDataProperties(code: string) {
    const result = await Effect.runPromise(transformAST(await ctx.parseOrThrow(code)));
    const ops = result.config.actions[0].startOperations;
    return ops.find(op => op.systemName === 'setData')?.operationData?.properties;
  }

  test('a runtime operand is negated while playing, not folded to false', async () => {
    const program = await ctx.parseOrThrow(actionWith('flag: boolean', 'log(!flag)'));
    const { config } = await Effect.runPromise(transformAST(program));
    expect(
      config.actions[0].startOperations.find(op => op.systemName === 'evaluate')?.operationData
    ).toEqual({ expressions: { logValue: '!$operationdata.flag' } });
  });

  describe('compile-time constant operands still fold', () => {
    test.each([
      ['!true', false],
      ['!false', true],
      ['!0', true],
      ['!1', false],
      ['!""', true],
      ['!"x"', false],
      ['!null', true],
      ['!@ON', false],
      ['!!@ON', true],
      ['!(1 > 2)', true],
    ])('%s', async (expr, expected) => {
      const properties = await setDataProperties(actionWith('', `setData({"a": ${expr}})`));
      expect(properties).toEqual({ a: expected });
    });

    test('a string constant that looks like a property chain folds by value', async () => {
      const properties = await setDataProperties(
        actionWith('', 'const str = "$operationdata.flag"\n      setData({"a": !@str})')
      );
      expect(properties).toEqual({ a: false });
    });
  });
});
