/**
 * Host renderers (spec 060 phase 3, FR-001; SC-001).
 *
 * `renderer <Name>` declares a class the host module exports under `renderers`;
 * it parses alone and among the other host declaration kinds. All declared
 * names of one extensions import share one namespace (FR-006, SC-005), and
 * the canvas controllers are built-in controller names (FR-007, SC-006).
 */

import { AstUtils, type LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CodeAction, Diagnostic } from 'vscode-languageserver';
import { isExtensionsImport, isHostRenderer } from '../generated/ast.js';
import {
  createTestContext,
  getErrors,
  getWarnings,
  setupCSSRegistry,
  type TestContext,
} from './test-helpers.js';

describe('renderer declaration', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const TIMELINE = '\ntimeline "t" in "#s" using raf { at 0s..1s [ selectElement("#s") ] }';

  it('parses alone and among the other kinds', async () => {
    const cases: Array<[string, string[]]> = [
      ['extensions "./h.ts" { renderer Globe }', ['HostRenderer']],
      [
        'extensions "./h.ts" { operation a() controller B() function c renderer Globe }',
        ['HostOperation', 'HostController', 'HostFunction', 'HostRenderer'],
      ],
    ];
    for (const [block, types] of cases) {
      const document = await ctx.parse(`${block}${TIMELINE}`);
      expect(document.parseResult.lexerErrors).toHaveLength(0);
      expect(document.parseResult.parserErrors).toHaveLength(0);
      const root = document.parseResult.value;
      const extensions = AstUtils.streamAst(root).find(isExtensionsImport);
      expect(extensions?.declarations.map(d => d.$type)).toEqual(types);
      const renderer = AstUtils.streamAst(root).find(isHostRenderer);
      expect(renderer?.name).toBe('Globe');
    }
  });
});

/** The diagnostic's code, wherever the validator put it. */
const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;

const PREFIX = 'extensions "./h.ts" { ';

/**
 * Source of a program whose extensions import holds `decls`. Without a styles
 * import an id selector is an unknown CSS id, so the selectors are tag names.
 */
const sourceOf = (decls: string): string =>
  `${PREFIX}${decls} }\ntimeline "t" in "div" using raf { at 0s..1s [ selectElement("div") ] }`;

const byCode = (document: LangiumDocument, code: string): Diagnostic[] =>
  getErrors(document).filter(d => codeOf(d) === code);

describe('host declarations (spec 060 phase 3, FR-006, FR-007)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** Parses and validates a program with `decls` in its extensions import. */
  const validate = async (decls: string): Promise<LangiumDocument> => {
    const { document } = await ctx.parseAndValidate(sourceOf(decls));
    expect(document.parseResult.lexerErrors).toHaveLength(0);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    return document;
  };

  describe('one namespace', () => {
    it.each([
      ['renderer selectElement', 'selectElement'],
      ['renderer CanvasController', 'CanvasController'],
      ['renderer PinnedLabelController', 'PinnedLabelController'],
      ['renderer LabelController', 'LabelController'],
      ['operation track() renderer track', 'track'],
      ['controller Pulse() renderer Pulse', 'Pulse'],
      ['function fmt renderer fmt', 'fmt'],
      ['renderer Pulse controller Pulse()', 'Pulse'],
      ['operation x() controller x()', 'x'],
      ['operation x() function x', 'x'],
      ['controller x() function x', 'x'],
    ])('%s: one host-name-clash on the last %s', async (decls, name) => {
      const document = await validate(decls);
      const clashes = byCode(document, 'host-name-clash');
      expect(clashes).toHaveLength(1);
      expect(document.textDocument.offsetAt(clashes[0].range.start)).toBe(
        PREFIX.length + decls.lastIndexOf(name)
      );
    });

    it.each([
      [
        'operation track() renderer track',
        "'track' is already declared as a host operation: names are unique across operations, controllers, functions, renderers and choreographies",
      ],
      [
        'renderer selectElement',
        "'selectElement' is an Eligius operation: a renderer needs another name",
      ],
      [
        'renderer CanvasController',
        "'CanvasController' is an Eligius controller: a renderer needs another name",
      ],
    ])('message of %s', async (decls, message) => {
      const clashes = byCode(await validate(decls), 'host-name-clash');
      expect(clashes).toHaveLength(1);
      expect(clashes[0].message).toBe(message);
    });

    it.each([
      ['operation x() operation x()', "Duplicate host operation 'x'"],
      ['renderer Globe renderer Globe', "Duplicate host renderer 'Globe'"],
    ])('same kind: duplicate only (%s)', async (decls, message) => {
      const document = await validate(decls);
      const duplicates = byCode(document, 'duplicate_host_declaration');
      expect(duplicates).toHaveLength(1);
      expect(duplicates[0].message).toBe(message);
      expect(byCode(document, 'host-name-clash')).toHaveLength(0);
    });

    it('same-kind duplicate after a cross-kind clash: the duplicate wins', async () => {
      const decls = 'operation x() controller x() controller x()';
      const document = await validate(decls);
      const clashes = byCode(document, 'host-name-clash');
      const duplicates = byCode(document, 'duplicate_host_declaration');
      expect(clashes).toHaveLength(1);
      expect(document.textDocument.offsetAt(clashes[0].range.start)).toBe(
        PREFIX.length + decls.indexOf('controller x') + 'controller '.length
      );
      expect(duplicates).toHaveLength(1);
      expect(duplicates[0].message).toBe("Duplicate host controller 'x'");
      expect(document.textDocument.offsetAt(duplicates[0].range.start)).toBe(
        PREFIX.length + decls.lastIndexOf('x')
      );
    });

    it('different names: clean', async () => {
      expect(getErrors(await validate('function Globe renderer Globe2'))).toEqual([]);
    });

    it('renderer alone: no exception', async () => {
      await expect(validate('renderer Globe')).resolves.toBeDefined();
      expect(getErrors(await validate('renderer Globe'))).toEqual([]);
    });

    it('a required parameter after an optional one: a warning', async () => {
      const code = 'required-after-optional';
      const document = await validate('operation a(x?: string, y: number) controller B(y, z?)');
      expect(
        getWarnings(document)
          .filter(d => codeOf(d) === code)
          .map(d => document.textDocument.getText(d.range))
      ).toEqual(['y']);
      expect(getErrors(document)).toEqual([]);
    });

    it('a slip in the name of a host operation: the declared name (F041)', async () => {
      const document = await validate(
        'operation trackEvent(name) }\naction f() [ trackEvnt("x") ] //'
      );
      expect(
        getErrors(document)
          .map(d => String(d.message))
          .join()
      ).toContain('trackEvent');
    });

    it('parameter duplicates still checked', async () => {
      const document = await validate('operation a(x, x) controller B(y, y) renderer Globe');
      expect(byCode(document, 'duplicate_host_parameter')).toHaveLength(2);
    });
  });

  describe('H10', () => {
    it.each(['controller CanvasController()', 'controller PinnedLabelController(target)'])(
      '%s',
      async decls => {
        expect(byCode(await validate(decls), 'host_controller_builtin')).toHaveLength(1);
      }
    );
  });
});

describe('CanvasController renderer (spec 060 phase 3, FR-005, SC-004)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
    // The selectors of these programs, so a clean program has no error at all
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['s'] });
  });

  const EXTENSIONS = 'extensions "./h.ts" {\n  renderer Globe\n}\n';

  /** A program: `before` at program level, `call` in an `at` start list. */
  const program = (call: string, before = EXTENSIONS): string =>
    `styles "./styles.css"\n${before}timeline "t" in "#s" using raf {\n  at 0s..1s [ selectElement("#s") ${call} ]\n}\n`;

  const validate = async (source: string): Promise<LangiumDocument> => {
    const { document } = await ctx.parseAndValidate(source);
    expect(document.parseResult.lexerErrors).toHaveLength(0);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    return document;
  };

  const GLOB = 'addController("CanvasController", "Glob")';

  it('declared: no error', async () => {
    const document = await validate(program('addController("CanvasController", "Globe")'));

    expect(getErrors(document)).toEqual([]);
  });

  it('misspelt: unknown-renderer with did-you-mean', async () => {
    const document = await validate(program(GLOB));

    const errors = byCode(document, 'unknown-renderer');
    expect(errors).toHaveLength(1);
    expect(document.textDocument.getText(errors[0].range)).toBe('"Glob"');
    expect(errors[0].message).toContain('Did you mean: Globe?');
  });

  it('empty literal', async () => {
    const document = await validate(program('addController("CanvasController", "")'));

    expect(byCode(document, 'unknown-renderer')).toHaveLength(1);
  });

  it('no extensions import: shows the declaration', async () => {
    const document = await validate(program('addController("CanvasController", "Globe")', ''));

    const errors = byCode(document, 'unknown-renderer');
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('renderer Globe');
  });

  it.each([
    ['const', program('addController("CanvasController", r)', `${EXTENSIONS}const r = "Globe"\n`)],
    [
      'action parameter',
      `styles "./styles.css"\n${EXTENSIONS}action a(r) [ selectElement("#s") addController("CanvasController", r) ]\ntimeline "t" in "#s" using raf {\n  at 0s..1s [ a("Globe") ]\n}\n`,
    ],
  ])('not a literal: %s', async (_case, source) => {
    const document = await validate(source);

    const errors = byCode(document, 'renderer-not-literal');
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toBe(
      'The renderer of a CanvasController must be a string literal naming a renderer declared in the extensions import (`renderer Name`)'
    );
  });

  it('LottieController is never checked', async () => {
    const document = await validate(
      program(
        'addController("LottieController", "./a.json") addController("LottieController", "./a.json", "Glob")'
      )
    );

    expect(byCode(document, 'unknown-renderer')).toHaveLength(0);
    expect(byCode(document, 'renderer-not-literal')).toHaveLength(0);
  });

  it('a library on its own', async () => {
    const literal = await ctx.parse(
      'library lib\naction a [ selectElement("#s") addController("CanvasController", "Anything") ]',
      { documentUri: 'file:///host-renderers/lib-1.eligian', validation: true }
    );
    expect((literal.diagnostics ?? []).filter(d => codeOf(d) === 'unknown-renderer')).toHaveLength(
      0
    );

    const parameter = await ctx.parse(
      'library lib\naction a(r) [ selectElement("#s") addController("CanvasController", r) ]',
      { documentUri: 'file:///host-renderers/lib-2.eligian', validation: true }
    );
    expect(
      (parameter.diagnostics ?? []).filter(d => codeOf(d) === 'renderer-not-literal')
    ).toHaveLength(1);
  });

  it.each([
    [
      'init',
      `styles "./styles.css"\n${EXTENSIONS}init [ selectElement("#s") ${GLOB} ]\ntimeline "t" in "#s" using raf {\n  at 0s..1s [ selectElement("#s") ]\n}\n`,
    ],
    ['at', program(GLOB)],
    [
      'on enter',
      `styles "./styles.css"\n${EXTENSIONS}timeline "t" in "#s" using raf {\n  on enter [ selectElement("#s") ${GLOB} ]\n  at 0s..1s [ selectElement("#s") ]\n}\n`,
    ],
    [
      'action body',
      `styles "./styles.css"\n${EXTENSIONS}action f [ selectElement("#s") ${GLOB} ]\ntimeline "t" in "#s" using raf {\n  at 0s..1s [ f() ]\n}\n`,
    ],
  ])('checked in %s', async (_place, source) => {
    const document = await validate(source);

    expect(byCode(document, 'unknown-renderer')).toHaveLength(1);
  });

  it('no quick fix', async () => {
    const document = await validate(program(GLOB));
    const diagnostics = byCode(document, 'unknown-renderer');
    expect(diagnostics).toHaveLength(1);

    const actions = (await ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(document, {
      textDocument: { uri: document.uri.toString() },
      range: diagnostics[0].range,
      context: { diagnostics },
    })) as CodeAction[] | undefined;

    expect((actions ?? []).filter(a => /renderer|Change to/i.test(a.title))).toEqual([]);
  });
});
