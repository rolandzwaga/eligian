/** What the metadata of Eligius says is in the objects and lists of its operations (spec 070, phase 4). */
import { describe, expect, test } from 'vitest';
import { createTestContext, DiagnosticSeverity } from '../../__tests__/test-helpers.js';
import { OPERATION_REGISTRY } from '../../compiler/operations/index.js';
import { messageText } from '../../utils/diagnostic-message.js';
import { showType } from '../types.js';

const ctx = createTestContext();

async function findings(statements: string, body = 'at 0s..1s [ ] [ ]'): Promise<string[]> {
  const { document, diagnostics } = await ctx.parseAndValidate(
    `${statements}\ntimeline "t" in "#stage" using raf { ${body} }`
  );
  return diagnostics
    .filter(({ code }) => code === 'parameter_type' || code === 'syntax-error')
    .map(
      ({ severity, message, range }) =>
        `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'} ${document.textDocument.getText(range)}: ${messageText(message)}`
    );
}

const inAction = (call: string) => findings(`action f() [ selectElement("#a") ${call} ]`);

test('the registry has the shapes', () => {
  const output = OPERATION_REGISTRY.getElementDimensions.outputs.find(
    ({ name }) => name === 'dimensions'
  );
  expect(output?.shape && showType(output.shape)).toBe('{ width: number, height: number }');
});

describe('the settings of an operation', () => {
  test.each([
    'validateForm({email: {required: true, email: true, pattern: "^x"}})',
    'validateForm({email: {minLength: $globaldata.length}})',
    'validateForm($globaldata.rules)',
    'tween({opacity: 0, delay: 1, ease: "power2.out", repeat: -1})',
    'tween({opacity: 0}, {opacity: 1, duration: 1, keyframes: [{x: 1}]})',
    'tween({opacity: 0, duration: 1}, null)',
    'tween(null, {x: $globaldata.x, attr: $globaldata.attr})',
    'tween({stagger: 0.1, x: 1})',
  ])('%s fits', async call => {
    expect(await inAction(call)).toEqual([]);
  });

  test('a rule that validateForm does not know', async () => {
    expect(await inAction('validateForm({email: {requird: true}})')).toEqual([
      "warning requird: Parameter 'validationRules.email' of 'validateForm' takes no field 'requird'. Did you mean: required?",
    ]);
  });

  test('a rule of the wrong type', async () => {
    expect(await inAction('validateForm({email: {minLength: "three"}})')).toEqual([
      'warning "three": Parameter \'validationRules.email.minLength\' of \'validateForm\' expects number; got "three"',
    ]);
  });

  test('a timing setting of a tween', async () => {
    expect(await inAction('tween({delay: "x"})')).toEqual([
      'warning "x": Parameter \'from.delay\' of \'tween\' expects number; got "x"',
    ]);
  });
});

describe('what a tween refuses', () => {
  test.each([
    ['at the field', 'tween({x: 1, onComplete: "x"})', 'onComplete'],
    ['in a keyframe', 'tween({keyframes: [{x: 1}, {onStart: 1}]})', 'onStart'],
    ['in a frame', 'tween({keyframes: {"50%": {paused: true}}})', 'paused'],
    ['timing in from, next to a to', 'tween({x: 1, duration: 2}, {x: 2})', 'duration'],
    ['a time that cannot be', 'tween({x: 1, duration: -2})', 'duration'],
  ])('%s', async (_what, call, field) => {
    const [finding, ...others] = await inAction(call);
    expect(others).toEqual([]);
    expect(finding).toMatch(new RegExp(`^error "?${field}"?: Parameter 'from.* is refused: `));
  });

  test('in a constant: at the argument', async () => {
    expect(
      await findings('const vars = {x: 1, paused: true}\naction f() [ tween(@vars) ]')
    ).toEqual([
      expect.stringMatching(/^error @vars: Parameter 'from.paused' of 'tween' is refused/),
    ]);
  });

  test('through the parameter of an action', async () => {
    expect(
      await findings('action f(vars) [ tween(vars) ]', 'at 0s..1s f({x: 1, paused: true})')
    ).toEqual([
      expect.stringMatching(
        /^error paused: Parameter 'vars.paused' of action 'f' is refused by 'tween': /
      ),
    ]);
  });
});
