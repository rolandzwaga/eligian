/**
 * Expression validator: operators (audit 2026-10-22, medium; runtime expressions).
 *
 * - An expression with runtime values is calculated while playing, where the compiler can put the
 *   operation for it, and only with values that are numbers.
 * - All-constant operations without a valid value (`10 % 0`, `"abc" - 1`, `true + 1`) used to
 *   fold to NaN (emitted as `null`); both the compiler and the editor now report them.
 *
 * Each case is checked against the compiler so the editor and compile result agree.
 */

import { Effect } from 'effect';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
  CSS_FIXTURES,
  createTestContext,
  DiagnosticSeverity,
  minimalProgram,
  setupCSSRegistry,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { transformAST } from '../../compiler/ast-transformer.js';
import {
  INVALID_CONSTANT_CODE,
  RUNTIME_CONCAT_CONTEXT_CODE,
  RUNTIME_OPERATOR_CODE,
} from '../expression-validator.js';

const CODES = new Set([INVALID_CONSTANT_CODE, RUNTIME_CONCAT_CONTEXT_CODE, RUNTIME_OPERATOR_CODE]);

describe('ExpressionValidator: runtime operands and invalid constants', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', CSS_FIXTURES.common);
  });

  const program = (actionBody: string, params: string[] = [], globals = '') =>
    `const N = 10\nconst ZERO = 0\n${globals}\n\n${minimalProgram({
      cssImport: true,
      containerSelector: '#container',
      actionParams: params.map(name => ({ name })),
      actionBody: `selectElement("#app")\n  ${actionBody}`,
      timelineBody: `at 0s..1s testAction(${params.map(() => '"v"').join(', ')})`,
    })}`;

  async function check(code: string) {
    const { diagnostics, document, program: ast } = await ctx.parseAndValidate(code);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    const errors = diagnostics.filter(
      d => d.severity === DiagnosticSeverity.Error && CODES.has(d.data?.code)
    );
    const compiled = await Effect.runPromise(Effect.result(transformAST(ast)));
    return { errors, compiled, document };
  }

  describe('rejected by editor and compiler with the same message', () => {
    test.each([
      ['modulo by zero', 'setData({"a": 10 % 0})', [], '', INVALID_CONSTANT_CODE],
      ['division by a zero const', 'setData({"a": @N / @ZERO})', [], '', INVALID_CONSTANT_CODE],
      ['string minus number', 'setData({"a": "abc" - 1})', [], '', INVALID_CONSTANT_CODE],
      ['boolean plus number', 'setData({"a": true + 1})', [], '', INVALID_CONSTANT_CODE],
      [
        'invalid global const',
        'setData({"a": 1})',
        [],
        'const modv = 10 % 0',
        INVALID_CONSTANT_CODE,
      ],
      [
        'invalid constant next to a runtime operand',
        'setData({"a": x + 10 % 0})',
        ['x'],
        '',
        INVALID_CONSTANT_CODE,
      ],
    ])('%s', async (_label, body, params, globals, code) => {
      const { errors, compiled } = await check(program(body, params, globals));
      expect(errors.map(e => e.data?.code)).toEqual([code]);
      expect(compiled._tag).toBe('Failure');
      expect(compiled._tag === 'Failure' && compiled.failure.message).toBe(errors[0].message);
    });

    test.each([['for (x in id + 1) { log() }'], ['for (x in !!id) { log() }']])(
      'where nothing can be calculated first, once: %s',
      async body => {
        const { errors, compiled } = await check(program(body, ['id']));
        expect(errors.map(e => e.data?.code)).toEqual([RUNTIME_CONCAT_CONTEXT_CODE]);
        expect(compiled._tag === 'Failure' && compiled.failure.message).toBe(errors[0].message);
      }
    );
  });

  describe('a calculation with what is no number', () => {
    test.each([
      ['log(n - "a")', '"a"', 'type string'],
      ['log(n * true)', 'true', 'type boolean'],
      ['log(-label)', 'label', 'type string'],
      ['log((n > 1) + n)', '(n > 1)', 'type boolean'],
      ['if (n + 1 > label * 2) { log() }', 'label', 'type string'],
      ['for (x in ["a", "b"]) { log(@@x + @@x) }', '@@x', 'To join texts'],
    ])('%s', async (body, place, message) => {
      const code = program(body).replace('testAction()', 'testAction(n, label: string)');
      const { errors, document } = await check(
        code.replace('testAction() ]', 'testAction(1, "a") ]')
      );
      expect(errors.map(e => e.data?.code)).toEqual([RUNTIME_OPERATOR_CODE]);
      expect(document.textDocument.getText(errors[0].range)).toBe(place);
      expect(errors[0].message).toContain(message);
    });

    test('a text that is read while playing can have a number in it', async () => {
      const { errors } = await check(program('getFormData() log($operationdata.formData.age + 1)'));
      expect(errors).toEqual([]);
    });

    test('an argument that the action calculates with', async () => {
      const { diagnostics } = await ctx.parseAndValidate(program('log(x + 1)', ['x']));
      expect(
        diagnostics.map(d => String(d.message)).filter(m => m.includes("operator '+'"))
      ).toHaveLength(1);
    });
  });

  describe('accepted by editor and compiler', () => {
    test.each([
      ['arithmetic', 'setData({"a": x + 10, "b": -x * 2})', ['x']],
      ['a comparison', 'setData({"a": x > 5, "b": x || "d"})', ['x']],
      ['a negation', 'const y = !x\n  log(!!(@y && @@loopIndex))', ['x']],
      ['arithmetic in an if', 'if (x + 1 > 5) {\n    selectElement("#app")\n  }', ['x']],
      ['constant arithmetic', 'setData({"a": @N * 2 + 1, "b": 2 ** 3})', []],
      ['string concatenation', 'setData({"a": "n=" + @N})', []],
      ['constant comparison', 'setData({"a": @N > 5})', []],
      ['runtime comparison in an if', 'if (x > 5 && !x) {\n    selectElement("#app")\n  }', ['x']],
      ['plain runtime reference', 'setData({"a": x})', ['x']],
      ['negative literal', 'setData({"a": -5})', []],
      [
        'null on the left of a runtime comparison in an if',
        'if (null == $globaldata.x) {\n    selectElement("#app")\n  }',
        [],
      ],
      [
        'null on the left of a runtime logical operator in an if',
        'if (null || $globaldata.x) {\n    selectElement("#app")\n  }',
        [],
      ],
    ])('%s', async (_label, body, params) => {
      const { errors, compiled } = await check(program(body, params));
      expect(errors).toHaveLength(0);
      expect(compiled._tag).toBe('Success');
    });

    test('a null constant compared with null folds', async () => {
      const { errors, compiled } = await check(
        program('if (@NUL == null) {\n    selectElement("#app")\n  }', [], 'const NUL = null')
      );
      expect(errors).toHaveLength(0);
      expect(compiled._tag).toBe('Success');
    });
  });
});
