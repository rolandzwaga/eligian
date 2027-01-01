/** The types of arguments are checked wherever the call stands (audit F140, F165). */

import { describe, expect, test } from 'vitest';
import { DiagnosticSeverity } from 'vscode-languageserver-types';
import { createTestContext } from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const ctx = createTestContext();

const HEADER = `
const n = 5
const text = "a"
action num(x: number) [ log(x) ]
action any(x) [ log(x) ]
action pair(item, x: number) [ log(x) ]
`;

/** The findings about types: severity and message */
async function findings(statements: string, body = '') {
  const { diagnostics } = await ctx.parseAndValidate(`${HEADER}${statements}
timeline "t" in "#stage" using raf { at 0s..1s any(1) ${body} }`);
  return diagnostics
    .filter(({ code }) => code === 'parameter_type')
    .map(({ severity, message }) => ({
      severity,
      message: messageText(message),
    }));
}

const { Warning, Error: ErrorSeverity } = DiagnosticSeverity;

describe('operations', () => {
  test('a literal is an error, the same value through a constant a warning', async () => {
    const [literal] = await findings('action f() [ selectElement("#a") addClass(5) ]');
    const [constant, ...rest] = await findings('action f() [ selectElement("#a") addClass(@n) ]');
    expect(literal.severity).toBe(ErrorSeverity);
    expect(constant).toEqual({ ...literal, severity: Warning });
    expect(rest).toEqual([]);
  });

  test.each([
    ['finds nothing', 'action f() [ selectElement(@n) ]'],
    ['throws', 'action f() [ broadcastEvent(@n, "x") ]'],
    ['has a fixed list', 'action f() [ announceToScreenReader("a", @text) ]'],
  ])('a constant is an error when the operation %s', async (_what, statements) => {
    expect(await findings(statements)).toMatchObject([{ severity: ErrorSeverity }]);
  });

  test.each([
    ['an annotated parameter', 'action f(x: number) [ selectElement(x) ]'],
    ['an operator', 'action f(x) [ selectElement("#a") addClass(@n * 2) ]'],
    ['a controller', 'action f() [ selectElement("#a") addController("LabelController", @n) ]'],
  ])('%s', async (_what, statements) => {
    expect(await findings(statements)).toMatchObject([{ severity: Warning }]);
  });

  test.each([
    ['a parameter without an annotation', 'action f(x) [ selectElement(x) ]'],
    ['a runtime value', 'action f() [ const v = $globaldata.x selectElement(@v) ]'],
    ['a text with a runtime value', 'action f(x) [ selectElement("#" + x) ]'],
    ['a constant of the right type', 'action f() [ selectElement(@text) wait(@n) ]'],
    ['a number as content', 'action f() [ selectElement("#a") setElementContent(@n) ]'],
    ['null', 'action f() [ const v = null selectElement(@v) ]'],
  ])('%s is no finding', async (_what, statements) => {
    expect(await findings(statements)).toEqual([]);
  });
});

describe('action calls', () => {
  test.each([
    ['an event', 'at 0s..1s num("a")'],
    ['the loop of an event', 'at 0s..1s for (i in [1]) { num("a") }'],
    ['a sequence', 'sequence { num("a") for 1s }'],
  ])('in %s are an error, once', async (_where, body) => {
    expect(await findings('', body)).toMatchObject([{ severity: ErrorSeverity }]);
  });

  test.each([
    ['a block', 'at 0s..1s [ num("a") ] [ ]'],
    ['a block of a sequence item', 'sequence { for 1s [ num("a") ] [ ] }'],
    ['the prelude of a sequence', 'sequence each [ num("a") ] { any(1) for 1s }'],
    ['a block of a stagger', 'stagger 100ms [1, 2] for 1s [ num("a") ] [ ]'],
    ['on enter', 'on enter [ num("a") ]'],
    ['a loop in a block', 'at 0s..1s [ for (i in [1]) { num(@text) } ] [ ]'],
    ['stagger', 'stagger 100ms [1, 2] with pair("a") for 1s'],
    ['run', 'on enter [ on click "#b" run num("a") ]'],
  ])('in %s are a warning', async (_where, body) => {
    expect(await findings('', body)).toEqual([
      {
        severity: Warning,
        message: expect.stringMatching(/^Parameter 'x' of action '\w+' expects number; got "a"$/),
      },
    ]);
  });

  test('in an action', async () => {
    expect(await findings('action f() [ num("a") ]')).toMatchObject([{ severity: Warning }]);
    expect(await findings('action f(x: string, y) [ num(x) num(y) any("a") ]')).toHaveLength(1);
  });
});
