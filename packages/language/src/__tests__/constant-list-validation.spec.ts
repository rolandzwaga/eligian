/**
 * Spec 060 phase 1, FR-005 / SC-003 (language part): a string literal for a constant-list
 * parameter of a built-in operation must be one of the list's values.
 *
 * The type check reports it as a `parameter_type` error that names the parameter, the
 * operation and the allowed values, with a did-you-mean hint. Controller constant lists are
 * checked too (spec 061 phase 4 FR-041, which replaced R-2), and `compile` rejects the literal
 * through its document validation.
 */

import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver-types';
import { compile } from '../compiler/pipeline.js';
import { createTestContext, setupCSSRegistry, type TestContext } from './test-helpers.js';

/** The layout (`#stage`, `#globe`) and styles of the phase's positional-orders spec (T005). */
const FIXTURE_DIR = fileURLToPath(
  new URL('../compiler/__tests__/__fixtures__/frame-parameters/', import.meta.url)
);

/** The `styles` import makes the CSS validation use the registry set up in `beforeEach`. */
const STYLES = 'styles "./styles.css"\n\n';

function program(call: string, header = STYLES, element = '#a'): string {
  return `${header}timeline "t" in "#stage" using raf {
  on enter [
    selectElement("${element}")
    addController("LottieController", "./intro.json", "t")
  ]
  at 0s..1s [
    ${call}
  ] []
}
`;
}

/** `checkParameterTypes` reports the registry code in the diagnostic's `code`. */
function parameterTypeErrors(errors: readonly Diagnostic[]): Diagnostic[] {
  return errors.filter(d => d.code === 'parameter_type');
}

describe('constant-list literals (spec 060 FR-005)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['stage', 'a'] });
  });

  async function errorsOf(source: string): Promise<Diagnostic[]> {
    const { errors } = await ctx.parseAndValidate(source);
    return errors;
  }

  it.each([
    ['5', '5'],
    ['true', 'true'],
    ['{ a: 1 }', 'a value of type object'],
    ['["append"]', 'a value of type array'],
  ])('%s is none of the texts (F039)', async (value, got) => {
    const errors = await errorsOf(program(`selectElement("#a") setElementContent("x", ${value})`));

    expect(errors.map(d => d.code)).toEqual(['parameter_type']);
    expect(errors[0].message).toContain(`expects one of: overwrite, append, prepend; got ${got}`);
  });

  it('null is a value, which the engine refuses', async () => {
    const errors = await errorsOf(program('selectElement("#a") setElementContent("x", null)'));
    expect(errors.map(({ code }) => code)).toEqual(['parameter_type']);
  });

  it('a misspelt easing: one parameter_type error with did-you-mean', async () => {
    const errors = await errorsOf(program('animateParameter("t", "p", 0, 1, "easeInOutCubik")'));

    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('parameter_type');
    expect(errors[0].message).toMatch(/Did you mean: .*easeInOutCubic/);
    expect(errors[0].message).toContain('easing');
    expect(errors[0].message).toContain('animateParameter');
    expect(errors[0].message).toContain('easeInOutExpo');
  });

  it('linear: 0 errors', async () => {
    const errors = await errorsOf(program('animateParameter("t", "p", 0, 1, "linear")'));

    expect(errors).toEqual([]);
  });

  it('a reference argument: 0 errors', async () => {
    const errors = await errorsOf(
      program('animateParameter("t", "p", 0, 1, @e)', `${STYLES}const e = "linear"\n\n`)
    );

    expect(errors).toEqual([]);
  });

  it('generic: insertionType "overwritee"', async () => {
    const bad = parameterTypeErrors(
      await errorsOf(program('setElementContent("<p>x</p>", "overwritee")'))
    );

    expect(bad).toHaveLength(1);
    expect(bad[0].message).toMatch(/Did you mean: overwrite/);
    expect(bad[0].message).toContain('insertionType');
    expect(bad[0].message).toContain('setElementContent');
    expect(bad[0].message).toContain('prepend');

    const good = parameterTypeErrors(
      await errorsOf(program('setElementContent("<p>x</p>", "overwrite")'))
    );
    expect(good).toEqual([]);
  });

  it('controller lists are checked too: KeyboardController scope', async () => {
    const scope = async (value: string) =>
      parameterTypeErrors(
        await errorsOf(program(`addController("KeyboardController", "space", [], {}, "${value}")`))
      );

    const bad = await scope('everywhere');
    expect(bad).toHaveLength(1);
    for (const text of ['scope', 'KeyboardController', 'document', 'element']) {
      expect(bad[0].message).toContain(text);
    }
    expect(await scope('element')).toEqual([]);
  });

  it('compile rejects it', async () => {
    const source = program(
      'animateParameter("t", "p", 0, 1, "easeInOutCubik")',
      'layout "./layout.html"\nstyles "./styles.css"\n\n',
      '#globe'
    );

    const error: unknown = await Effect.runPromise(
      Effect.flip(compile(source, { sourceUri: `${FIXTURE_DIR}main.eligian` }))
    );

    const text =
      typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : String(error);
    expect(text).toMatch(/Did you mean: .*easeInOutCubic/);
  });
});
