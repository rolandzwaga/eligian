/**
 * Spec 060 phase 4: shader imports (FR-001 … FR-009, FR-028).
 *
 * `as shader` names an asset type in a named import; a GLSL source imported
 * this way is delivered to a renderer as an Eligius template.
 */

import { stripBom } from '@eligian/shared-utils';
import { Effect } from 'effect';
import { AstUtils, GrammarUtils, type LangiumDocument } from 'langium';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import { transformAST } from '../compiler/ast-transformer.js';
import {
  isDefaultImport,
  isNamedImport,
  isStringLiteral,
  isVariableReference,
  type NamedImport,
  type Program,
  type VariableReference,
} from '../generated/ast.js';
import { messageText } from '../utils/diagnostic-message.js';
import { getShaderImports, isShaderImport } from '../utils/program-helpers.js';
import {
  buildShaderTemplates,
  isInRendererOptions,
  shaderTemplateName,
} from '../utils/shader-imports.js';
import { shaderOutsideRendererOptionsMessage } from '../validators/shader-validator.js';
import {
  createTestContext,
  DiagnosticSeverity,
  getErrors,
  setupCSSRegistry,
  type TestContext,
} from './test-helpers.js';

/** The diagnostic's code, wherever the validator put it. */
const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;

describe('shader imports (spec 060 phase 4)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['stage', 'a'] });
  });

  const program = (body: string) =>
    `styles "./styles.css"\n${body}\ntimeline "t" in "#stage" using raf {}`;

  describe('shader asset type', () => {
    it('as shader parses as an asset type', async () => {
      const { document, program: ast } = await ctx.parseAndValidate(
        program('import notes from "./notes.txt" as shader')
      );
      expect(document.parseResult.lexerErrors).toEqual([]);
      expect(document.parseResult.parserErrors).toEqual([]);
      const namedImport = ast.statements.find(statement => statement.$type === 'NamedImport');
      expect(namedImport).toMatchObject({ name: 'notes', assetType: 'shader' });
    });

    it.each([
      ['import globeFrag from "./globe.frag"'],
      ['import sky from "./sky.VERT"'],
      ['import noise from "./a.min.glsl"'],
      ['import notes from "./notes.txt" as shader'],
    ])('%s parses and validates', async source => {
      const { document } = await ctx.parseAndValidate(program(source));
      expect(document.parseResult.lexerErrors).toEqual([]);
      expect(document.parseResult.parserErrors).toEqual([]);
      expect(getErrors(document)).toEqual([]);
      const unknownExtension = (document.diagnostics ?? []).filter(
        d =>
          String(codeOf(d) ?? '').includes('UNKNOWN_EXTENSION') ||
          messageText(d.message).includes('UNKNOWN_EXTENSION')
      );
      expect(unknownExtension).toEqual([]);
    });
  });

  describe('shader import helpers', () => {
    const source = program(
      [
        'import a from "./a.frag"',
        'import b from "./b.txt" as shader',
        'import c from "./c.frag" as css',
        'import d from "./d.html"',
      ].join('\n')
    );

    const parseProgram = async (): Promise<Program> => (await ctx.parse(source)).parseResult.value;

    it('isShaderImport', async () => {
      const imports = (await parseProgram()).statements.filter(
        (s): s is NamedImport => s.$type === 'NamedImport'
      );
      const byName = new Map(imports.map(imp => [imp.name, imp]));
      expect(isShaderImport(byName.get('a')!)).toBe(true);
      expect(isShaderImport(byName.get('b')!)).toBe(true);
      expect(isShaderImport(byName.get('c')!)).toBe(false);
      expect(isShaderImport(byName.get('d')!)).toBe(false);
    });

    it('getShaderImports', async () => {
      expect(getShaderImports(await parseProgram()).map(imp => imp.name)).toEqual(['a', 'b']);
    });
  });

  describe('shaderTemplateName', () => {
    it.each([
      ['./globe.frag', 'shader/globe.frag'],
      ['globe.frag', 'shader/globe.frag'],
      ['./shaders/../globe.frag', 'shader/globe.frag'],
      ['./shaders/sky.vert', 'shader/shaders/sky.vert'],
      ['../shared/noise.glsl', 'shader/../shared/noise.glsl'],
      ['.\\shaders\\sky.vert', 'shader/shaders/sky.vert'],
    ])('%s → %s', (importPath, expected) => {
      expect(shaderTemplateName(importPath)).toBe(expected);
    });
  });

  describe('stripBom', () => {
    it.each([
      ['\uFEFFabc', 'abc'],
      ['\uFEFF\uFEFFabc', '\uFEFFabc'],
      ['a\uFEFFb', 'a\uFEFFb'],
      ['', ''],
    ])('%j → %j', (text, expected) => {
      expect(stripBom(text)).toBe(expected);
    });
  });

  describe('buildShaderTemplates', () => {
    const parseProgram = async (body: string): Promise<Program> =>
      (await ctx.parse(program(body))).parseResult.value;

    const imports = [
      'import a from "./globe.frag"',
      'import b from "./x/../globe.frag"',
      'import c from "./shaders/sky.vert"',
    ].join('\n');

    it('one entry per template name, first import wins, BOM stripped, import order', async () => {
      const templates = buildShaderTemplates(await parseProgram(imports), {
        './globe.frag': '\uFEFFg',
        './x/../globe.frag': 'other',
        './shaders/sky.vert': 's',
      });
      expect(templates).toEqual({ 'shader/globe.frag': 'g', 'shader/shaders/sky.vert': 's' });
      expect(Object.keys(templates ?? {})).toEqual([
        'shader/globe.frag',
        'shader/shaders/sky.vert',
      ]);
    });

    it('undefined shaderTexts → undefined', async () => {
      expect(buildShaderTemplates(await parseProgram(imports), undefined)).toBeUndefined();
    });

    it('a program without shader imports → undefined', async () => {
      const ast = await parseProgram('import d from "./d.html"');
      expect(buildShaderTemplates(ast, { './d.html': '<p>d</p>' })).toBeUndefined();
    });

    it('shader imports whose paths are not in shaderTexts → undefined', async () => {
      const ast = await parseProgram(imports);
      expect(buildShaderTemplates(ast, { './other.frag': 'o' })).toBeUndefined();
    });
  });

  describe('isInRendererOptions', () => {
    const source = (call: string) =>
      [
        'extensions "./host.ts" { renderer Globe }',
        `init [ selectElement("#stage") ${call} ]`,
        'timeline "t" in "#stage" using raf {}',
      ].join('\n');

    const literalX = async (call: string) => {
      const document = await ctx.parse(source(call));
      expect(document.parseResult.lexerErrors).toEqual([]);
      expect(document.parseResult.parserErrors).toEqual([]);
      const literal = AstUtils.streamAst(document.parseResult.value)
        .filter(isStringLiteral)
        .find(node => node.value === 'x');
      expect(literal).toBeDefined();
      return literal!;
    };

    it('a literal nested in rendererOptions (argument 3) → true', async () => {
      const node = await literalX(
        'addController("CanvasController", "Globe", "g", { a: { b: ["x"] } })'
      );
      expect(isInRendererOptions(node)).toBe(true);
    });

    it('the same literal as argument 2 → false', async () => {
      const node = await literalX('addController("CanvasController", "Globe", "x", { a: 1 })');
      expect(isInRendererOptions(node)).toBe(false);
    });
  });

  /** A program whose init attaches a CanvasController with `options` as rendererOptions. */
  const rendererProgram = (imports: string, options: string, extra = '') =>
    program(
      [
        'extensions "./host.ts" { renderer Globe }',
        imports,
        extra,
        `init [ selectElement("#stage") addController("CanvasController", "Globe", "g", ${options}) ]`,
      ].join('\n')
    );

  const messagesOf = (diagnostics: Diagnostic[]) => diagnostics.map(d => messageText(d.message));

  describe('references and names', () => {
    it('@f links to the NamedImport', async () => {
      const { program: ast } = await ctx.parseAndValidate(
        rendererProgram('import f from "./globe.frag"', '{ a: @f }')
      );
      const references = AstUtils.streamAst(ast).filter(isVariableReference).toArray();
      expect(references).toHaveLength(1);
      const target = references[0].variable?.ref;
      expect(isNamedImport(target)).toBe(true);
      expect(target?.name).toBe('f');
    });

    it('@g without an import: unresolved reference', async () => {
      const { document } = await ctx.parseAndValidate(rendererProgram('', '{ a: @g }'));
      const errors = getErrors(document);
      expect(errors).toHaveLength(1);
      expect(messageText(errors[0].message)).toContain('g');
      // The same linking error an HTML-free `@g` gives today
      const { document: reference } = await ctx.parseAndValidate(
        program('action show [ selectElement("#stage") setElementContent(@g) ]')
      );
      expect(messagesOf(errors)).toEqual(messagesOf(getErrors(reference)));
    });

    it('const f beside import f: the errors of the .html variant', async () => {
      // FR-008: no new diagnostic. Today an HTML import named f beside
      // `const f = 1` reports no collision error, and a shader import does the same
      const { document: html } = await ctx.parseAndValidate(
        rendererProgram('import f from "./f.html"', '{ a: 1 }', 'const f = 1')
      );
      const expected = messagesOf(getErrors(html));
      const { document } = await ctx.parseAndValidate(
        rendererProgram('import f from "./globe.frag"', '{ a: 1 }', 'const f = 1')
      );
      expect(messagesOf(getErrors(document))).toEqual(expected);
    });

    it('two imports named f: DUPLICATE_IMPORT_NAME', async () => {
      const { document: html } = await ctx.parseAndValidate(
        rendererProgram('import f from "./a.html"\nimport f from "./b.html"', '{ a: 1 }')
      );
      const expected = messagesOf(getErrors(html));
      const { document, program: ast } = await ctx.parseAndValidate(
        rendererProgram('import f from "./a.frag"\nimport f from "./b.frag"', '{ a: 1 }')
      );
      const errors = getErrors(document);
      expect(errors).toHaveLength(1);
      expect(messagesOf(errors)).toEqual(expected);
      const second = ast.statements.filter(isNamedImport)[1];
      const nameNode = GrammarUtils.findNodeForProperty(second.$cstNode, 'name');
      expect(errors[0].range).toEqual(nameNode?.range);
    });

    it('two names for one path: no diagnostic', async () => {
      const { document } = await ctx.parseAndValidate(
        rendererProgram(
          'import a from "./globe.frag"\nimport b from "./globe.frag"',
          '{ a: @a, b: @b }'
        )
      );
      const shaderCodes = (document.diagnostics ?? []).filter(d =>
        String(codeOf(d) ?? '').startsWith('shader-')
      );
      expect(shaderCodes).toEqual([]);
      expect(getErrors(document)).toEqual([]);
    });
  });

  describe('compiled placeholders', () => {
    const rendererOptionsOf = async (source: string) => {
      const { program: ast } = await ctx.parseAndValidate(source);
      const { config } = await Effect.runPromise(transformAST(ast));
      const init = (config.initActions ?? []).filter(action => action.name === 'init');
      expect(init).toHaveLength(1);
      const add = init[0].startOperations.filter(op => op.systemName === 'addControllerToElement');
      expect(add).toHaveLength(1);
      return (add[0].operationData as { rendererOptions?: unknown }).rendererOptions;
    };

    it('@f compiles to template:shader/globe.frag without a source path', async () => {
      expect(
        await rendererOptionsOf(rendererProgram('import f from "./globe.frag"', '{ a: @f }'))
      ).toEqual({ a: 'template:shader/globe.frag' });
    });

    it('two paths, one name; one path, two names', async () => {
      expect(
        await rendererOptionsOf(
          rendererProgram(
            'import a from "./globe.frag"\nimport b from "./x/../globe.frag"',
            '{ a: @a, b: @b }'
          )
        )
      ).toEqual({ a: 'template:shader/globe.frag', b: 'template:shader/globe.frag' });
    });

    it('a path leaving the directory validates', async () => {
      const source = rendererProgram('import n from "../shared/noise.glsl"', '{ a: @n }');
      const { document } = await ctx.parseAndValidate(source);
      expect(getErrors(document)).toEqual([]);
      expect(await rendererOptionsOf(source)).toEqual({
        a: 'template:shader/../shared/noise.glsl',
      });
    });
  });

  /** A program with a renderer, a host operation, a host controller and the shader import f. */
  const placementProgram = (parts: { init?: string; timeline?: string; extra?: string }) =>
    [
      'styles "./styles.css"',
      'extensions "./host.ts" { renderer Globe  operation track(x)  controller Spin(n) }',
      'import f from "./globe.frag"',
      parts.extra ?? '',
      parts.init !== undefined ? `init [ ${parts.init} ]` : '',
      `timeline "t" in "#stage" using raf { ${parts.timeline ?? ''} }`,
    ].join('\n');

  const shaderOutside = (document: LangiumDocument) =>
    (document.diagnostics ?? []).filter(d => codeOf(d) === 'shader-outside-renderer-options');
  const shaderCount = (document: LangiumDocument) => shaderOutside(document).length;

  const nested = 'addController("CanvasController", "Globe", "g", { a: { b: [@f] } })';
  const select = 'selectElement("#stage")';

  const allowed: Array<[string, string]> = [
    ['init', placementProgram({ init: `${select} ${nested}` })],
    ['an at block', placementProgram({ timeline: `at 0s..1s [ ${select} ${nested} ]` })],
    ['on enter', placementProgram({ timeline: `on enter [ ${select} ${nested} ]` })],
    ['on leave', placementProgram({ timeline: `on leave [ ${select} ${nested} ]` })],
    ['an action body', placementProgram({ extra: `action spinUp [ ${select} ${nested} ]` })],
    [
      'an event action',
      placementProgram({ extra: `on event "timeline-play" action go [ ${select} ${nested} ]` }),
    ],
    [
      'init (flat)',
      placementProgram({
        init: `${select} addController("CanvasController", "Globe", "g", { a: @f })`,
      }),
    ],
  ];

  const inInit = (call: string) => placementProgram({ init: `${select} ${call}` });
  const rejected: Array<[string, string]> = [
    [
      'rendererOptions is the reference',
      inInit('addController("CanvasController", "Globe", "g", @f)'),
    ],
    ['the controller name', inInit('addController("CanvasController", "Globe", @f)')],
    ['maxPixelRatio', inInit('addController("CanvasController", "Globe", "g", {}, @f)')],
    ['renderWhenHidden', inInit('addController("CanvasController", "Globe", "g", {}, 2, @f)')],
    ['setElementContent', inInit('setElementContent(@f)')],
    ['getImport', inInit('getImport(@f)')],
    ['another controller', inInit('addController("LottieController", @f)')],
    ['a host operation', inInit('track(@f)')],
    [
      'an action call',
      placementProgram({ extra: 'action spin(x) [ log(x) ]', init: `${select} spin(@f)` }),
    ],
    ['a const', placementProgram({ extra: 'const c = @f' })],
    ['an expression', inInit('setElementContent("x" + @f)')],
    ['a condition', inInit('if (@f) { log("x") }')],
    ['a for collection', inInit('for (x in @f) { log("x") }')],
    ['a host controller', inInit('addController("Spin", @f)')],
  ];

  /** The one `@f` reference of a parsed program. */
  const referenceOf = (ast: Program): VariableReference => {
    const references = AstUtils.streamAst(ast)
      .filter(isVariableReference)
      .filter(ref => ref.variable?.$refText === 'f')
      .toArray();
    expect(references).toHaveLength(1);
    return references[0];
  };

  describe('placement', () => {
    it.each(allowed)('allowed in %s', async (_where, source) => {
      const { document } = await ctx.parseAndValidate(source);
      expect(document.parseResult.parserErrors).toEqual([]);
      expect(shaderCount(document)).toBe(0);
      expect(getErrors(document).map(d => messageText(d.message))).toEqual([]);
    });

    it.each(rejected)(
      '%s: shader-outside-renderer-options on the reference',
      async (_w, source) => {
        const { document, program: ast } = await ctx.parseAndValidate(source);
        expect(document.parseResult.parserErrors).toEqual([]);
        const found = shaderOutside(document);
        expect(found).toHaveLength(1);
        expect(found[0].range).toEqual(referenceOf(ast).$cstNode?.range);
        expect(found[0].severity).toBe(DiagnosticSeverity.Error);
        expect(messageText(found[0].message)).toBe(shaderOutsideRendererOptionsMessage('f'));
      }
    );

    it('the predicate matches the validator on every SC-006 case', async () => {
      for (const [, source] of [...allowed, ...rejected]) {
        const { document, program: ast } = await ctx.parseAndValidate(source);
        expect(isInRendererOptions(referenceOf(ast))).toBe(shaderCount(document) === 0);
      }
    });
  });

  describe('shader file as HTML', () => {
    const withCode = (document: LangiumDocument, code: string) =>
      (document.diagnostics ?? []).filter(d => codeOf(d) === code);

    it('layout "./globe.frag": one shader-file-as-html on the path', async () => {
      const { document, program: ast } = await ctx.parseAndValidate(
        program('layout "./globe.frag"')
      );
      const found = withCode(document, 'shader-file-as-html');
      expect(found).toHaveLength(1);
      const layout = ast.statements.filter(isDefaultImport).find(imp => imp.type === 'layout');
      expect(found[0].range).toEqual(
        GrammarUtils.findNodeForProperty(layout?.$cstNode, 'path')?.range
      );
    });

    it('as html: one shader-file-as-html on assetType, no asset-type-conflict', async () => {
      const { document, program: ast } = await ctx.parseAndValidate(
        program('import a from "./globe.frag" as html')
      );
      const found = withCode(document, 'shader-file-as-html');
      expect(found).toHaveLength(1);
      const imp = ast.statements.find(isNamedImport);
      expect(found[0].range).toEqual(
        GrammarUtils.findNodeForProperty(imp?.$cstNode, 'assetType')?.range
      );
      expect(withCode(document, 'asset-type-conflict')).toHaveLength(0);
    });

    it('as css: asset-type-conflict, no shader-file-as-html', async () => {
      const { document } = await ctx.parseAndValidate(
        program('import a from "./globe.frag" as css')
      );
      expect(withCode(document, 'shader-file-as-html')).toHaveLength(0);
      expect(withCode(document, 'asset-type-conflict')).toHaveLength(1);
    });

    it('styles "./globe.frag": no shader-file-as-html', async () => {
      const { document } = await ctx.parseAndValidate(
        'styles "./globe.frag"\ntimeline "t" in "#stage" using raf {}'
      );
      expect(withCode(document, 'shader-file-as-html')).toHaveLength(0);
    });
  });
});
