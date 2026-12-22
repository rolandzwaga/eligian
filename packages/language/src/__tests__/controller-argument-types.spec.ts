/**
 * Literal arguments of `addController` are checked against the parameter types of
 * the controller, an Eligius one or a host one (spec 061 phase 4, FR-041, SC-014).
 */
import { AstUtils, type LangiumDocument } from 'langium';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import { isOperationCall } from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { createTestContext, setupCSSRegistry, type TestContext } from './test-helpers.js';

/** A program with `prelude` and `call` in the timeline's `on enter` block. */
const source = (call: string, prelude = ''): string => `styles "./styles.css"
${prelude}
timeline "Main" in "#stage" using raf {
  on enter [
    selectElement("#menu")
    ${call}
  ]
  at 0s..2s [ selectElement("#stage") ] []
}`;

const host = (declaration: string): string => `extensions "./host.ts" { ${declaration} }`;

const withCode = (diagnostics: readonly Diagnostic[], code: string): Diagnostic[] =>
  diagnostics.filter(d => (d.code ?? (d.data as { code?: string } | undefined)?.code) === code);

describe('addController argument types (spec 061 phase 4)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['stage', 'menu'] });
  });

  async function validate(call: string, prelude?: string) {
    const { document, program, errors } = await ctx.parseAndValidate(source(call, prelude));
    expect(document.parseResult.parserErrors).toEqual([]);
    return { program, errors, typeErrors: withCode(errors, 'parameter_type') };
  }

  it('reports each wrong literal at its own argument', async () => {
    const { program, typeErrors } = await validate(
      'addController("NavigationController", "yes", 3, "nope")'
    );
    const call = AstUtils.streamAllContents(program)
      .filter(isOperationCall)
      .find(node => getOperationCallName(node) === 'addController');

    expect(typeErrors.map(d => d.range)).toEqual([
      call?.args[1].$cstNode?.range,
      call?.args[2].$cstNode?.range,
    ]);
    expect(typeErrors[0].message).toContain("'play'");
    expect(typeErrors[1].message).toContain("'itemTemplate'");
  });

  it.each([
    { name: 'a literal of the right type', args: 'true', prelude: '' },
    {
      name: 'an html import',
      args: 'true, @item',
      prelude: 'import item from "./item.html"',
    },
    { name: 'a value known at runtime only', args: '$globaldata.x', prelude: '' },
    { name: 'null', args: 'null', prelude: '' },
  ])('accepts $name', async ({ args, prelude }) => {
    const { typeErrors } = await validate(
      `addController("NavigationController", ${args})`,
      prelude
    );

    expect(typeErrors).toEqual([]);
  });

  it('checks the other Eligius controllers', async () => {
    const { typeErrors } = await validate('addController("MutationObserverController", "yes")');

    expect(typeErrors).toHaveLength(1);
  });

  it.each([
    { parameter: 'count: number', argument: '"three"', expected: 1 },
    { parameter: 'count: number', argument: '3', expected: 0 },
    { parameter: 'count', argument: '3', expected: 0 },
    { parameter: 'count', argument: '"three"', expected: 0 },
  ])(
    'host controller Confetti($parameter) with $argument: $expected',
    async ({ parameter, argument, expected }) => {
      const { typeErrors } = await validate(
        `addController("Confetti", ${argument})`,
        host(`controller Confetti(${parameter})`)
      );

      expect(typeErrors).toHaveLength(expected);
    }
  );

  it.each([
    { call: 'addController("CanvasController", 3)', code: 'renderer-not-literal' },
    {
      call: 'addController("PinnedLabelController", "globe", 3)',
      code: 'invalid-pinned-label-anchor',
    },
  ])('leaves an argument with a check of its own to $code', async ({ call, code }) => {
    const { errors, typeErrors } = await validate(call);

    expect(withCode(errors, code)).toHaveLength(1);
    expect(typeErrors).toEqual([]);
  });

  it('checks the other arguments of those controllers', async () => {
    const canvas = await validate('addController("CanvasController", 3, 4)');
    const label = await validate('addController("PinnedLabelController", 5, 3)');

    expect(canvas.typeErrors).toHaveLength(1);
    expect(canvas.typeErrors[0].message).toContain("'target'");
    expect(label.typeErrors).toHaveLength(1);
    expect(label.typeErrors[0].message).toContain("'target'");
  });

  it.each([
    { name: 'an unknown controller', call: 'addController("Nope", 3)', code: 'unknown_controller' },
    {
      name: 'too many arguments',
      call: 'addController("ProgressbarController", 3)',
      code: 'too_many_parameters',
    },
  ])('$name gives no type error', async ({ call, code }) => {
    const { errors, typeErrors } = await validate(call);

    expect(withCode(errors, code)).toHaveLength(1);
    expect(typeErrors).toEqual([]);
  });
});

describe('currentClass (spec 061 phase 4)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', {
      classes: ['active', 'done'],
      ids: ['stage', 'menu'],
    });
  });

  async function validate(call: string, prelude?: string) {
    const { document, errors } = await ctx.parseAndValidate(source(call, prelude));
    expect(document.parseResult.parserErrors).toEqual([]);
    return { document, errors, classErrors: withCode(errors, 'unknown_css_class') };
  }

  const textAt = (document: LangiumDocument, diagnostic: Diagnostic): string =>
    document.textDocument.getText(diagnostic.range);

  it('reports an unknown class at its argument', async () => {
    const { document, classErrors } = await validate(
      'addController("NavigationController", true, null, "nope")'
    );

    expect(classErrors.map(d => textAt(document, d))).toEqual(['"nope"']);
  });

  it('suggests a class of the imported CSS', async () => {
    const { classErrors } = await validate(
      'addController("NavigationController", true, null, "activ")'
    );

    expect(classErrors.map(d => d.message)).toEqual([
      "Unknown CSS class: 'activ'. Did you mean: active?",
    ]);
  });

  it.each([
    { name: 'a known class', args: '"NavigationController", true, null, "active"' },
    { name: 'a value known at runtime only', args: '"NavigationController", true, null, $scope.x' },
    { name: 'a string for a parameter of another type', args: '"LabelController", "nope"' },
  ])('accepts $name', async ({ args }) => {
    const { classErrors } = await validate(`addController(${args})`);

    expect(classErrors).toEqual([]);
  });

  it('reports the wrong types and the unknown class of one call', async () => {
    const { errors, classErrors } = await validate(
      'addController("NavigationController", "yes", 3, "nope")'
    );

    expect(withCode(errors, 'parameter_type')).toHaveLength(2);
    expect(classErrors).toHaveLength(1);
  });

  it('checks a class passed through an action parameter at the call of the action', async () => {
    const { document, classErrors } = await validate(
      'menu("nope")',
      `action menu(cls: string) [
  selectElement("#menu")
  addController("NavigationController", true, null, cls)
]`
    );

    expect(classErrors.map(d => textAt(document, d))).toEqual(['"nope"']);
  });

  it.each([
    { parameter: 'currentClass', args: 'true, null, "|"', expected: ['active', 'done'] },
    { parameter: 'itemTemplate', args: 'true, "|"', expected: [] },
  ])('completes in $parameter: $expected', async ({ args, expected }) => {
    const text = source(`addController("NavigationController", ${args})`);
    const offset = text.indexOf('|');
    // Validation registers the imported CSS for the document
    const { document } = await ctx.parseAndValidate(text.replace('|', ''));
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument: { uri: document.uri.toString() },
      position: document.textDocument.positionAt(offset),
    });
    const labels = (list?.items ?? []).map(item => item.label);

    expect(labels.filter(label => label === 'active' || label === 'done').sort()).toEqual(expected);
  });
});
