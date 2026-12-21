/**
 * Keyword-tolerant names (audit 2026-10-22, medium: "Many grammar keywords
 * cannot be used as identifiers, property-chain segments or object keys").
 *
 * Contextual keywords (event, from, at, in, html, string, the time units, ...)
 * are valid parameter, const, for-item and import names (`Identifier` rule).
 * Every keyword is a valid object key and property-chain segment
 * (`FeatureName` rule). Reserved keywords (if, for, const, true, ...) are still
 * rejected as names, and none of these keywords is offered as a completion
 * where a name is expected.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { expectCompletion } from 'langium/test';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { CompletionList } from 'vscode-languageserver-protocol';
import { transformAST } from '../compiler/ast-transformer.js';
import { compile } from '../compiler/pipeline.js';
import { RESERVED_KEYWORDS } from '../type-system-typir/types/typir-types.js';
import { messageText } from '../utils/diagnostic-message.js';
import { RESERVED_KEYWORDS as VALIDATION_RESERVED_KEYWORDS } from '../validators/validation-constants.js';
import {
  createTestContext,
  DiagnosticSeverity,
  setupCSSRegistry,
  type TestContext,
} from './test-helpers.js';

describe('Keywords as names', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['a', 'root'] });
  });

  const program = (body: string) => `
    styles "./styles.css"
    ${body}
    timeline "t" in "#root" using raf {}
  `;

  async function parseOk(code: string) {
    const result = await ctx.parseAndValidate(code);
    expect(result.document.parseResult.lexerErrors).toEqual([]);
    expect(result.document.parseResult.parserErrors.map(e => e.message)).toEqual([]);
    return result;
  }

  async function compiled(code: string) {
    const { program: ast, errors } = await parseOk(code);
    expect(errors.map(e => e.message)).toEqual([]);
    return Effect.runPromise(transformAST(ast));
  }

  /**
   * Properties of the action's setOperationData, used as a neutral container for
   * values (its keys are free-form; setData keys must be `$operationdata.`-style
   * targets).
   */
  function setDataProps(result: Awaited<ReturnType<typeof compiled>>, actionIndex = 0) {
    return result.config.actions[actionIndex].startOperations.find(
      op => op.systemName === 'setOperationData'
    )?.operationData?.properties;
  }

  describe('parameter names', () => {
    test.each([
      'event',
      'object',
      'layout',
      's',
      'ms',
      'from',
      'at',
      'in',
      'html',
      'string',
      'with',
      'scope',
    ])('action f(%s) parses, resolves and compiles', async name => {
      const result = await compiled(
        program(`action f(${name}) [ selectElement("#a") setOperationData({"v": ${name}}) ]`)
      );
      expect(setDataProps(result)).toEqual({ v: `$operationdata.${name}` });
    });

    test('event action parameter named `event`', async () => {
      const result = await compiled(
        program(
          'on event "dom-mutation" action hh(event) [ selectElement("#a") setOperationData({"v": event}) ]\naction init [ selectElement("#a") ]'
        )
      );
      expect(JSON.stringify(result.config)).toContain('$operationData.eventArgs.0');
    });

    test('typed parameter whose name is a type keyword: f(object: object)', async () => {
      await compiled(program('action f(object: object) [ selectElement("#a") ]'));
    });
  });

  describe('const, for-loop item and import names', () => {
    test('const s = 5 folds through @s', async () => {
      const result = await compiled(
        program('const s = 5\naction f [ selectElement("#a") setOperationData({"v": @s}) ]')
      );
      expect(setDataProps(result)).toEqual({ v: 5 });
    });

    test('for (s in items) aliases @@s', async () => {
      const result = await compiled(
        program(
          'action f(items) [ for (s in items) { selectElement("#a") setOperationData({"v": @@s}) } ]'
        )
      );
      expect(JSON.stringify(result.config)).toContain('$scope.currentItem');
    });

    test('import video from a media file parses', async () => {
      const { program: ast } = await parseOk("import video from './intro.mp4'");
      expect(ast.statements[0]).toMatchObject({ $type: 'NamedImport', name: 'video' });
    });
  });

  describe('init as a name', () => {
    test.each([
      [
        'action init called from a timeline',
        `styles "./styles.css"
    action init [ selectElement("#a") ]
    timeline "t" in "#root" using raf { at 0s..1s init() }`,
      ],
      ['a parameter', program('action f(init) [ selectElement(init) ]')],
      [
        'a const',
        program('const init = 1\naction f [ selectElement("#a") setOperationData({"v": @init}) ]'),
      ],
      [
        'a for item',
        program(
          'action f [ for (init in [1, 2]) { selectElement("#a") setOperationData({"v": @@init}) } ]'
        ),
      ],
      ['an object key', program('action f [ selectElement("#a") setOperationData({ init: 1 }) ]')],
      ['a chain segment', program('action f [ selectElement("#a") log($operationdata.init) ]')],
    ])('%s', async (_name, source) => {
      const result = await compiled(source);
      expect(result.config).toBeDefined();
    });

    test('a named import validates and compiles', async () => {
      // The HTML import is read from disk relative to the source file, so the
      // compile runs on a real directory holding ./a.html.
      const source = program(
        'import init from \'./a.html\'\naction f [ selectElement("#a") setElementContent(@init) ]'
      );
      const { program: ast, errors } = await parseOk(source);
      expect(errors.map(e => e.message)).toEqual([]);
      const namedImport = ast.statements.find(statement => statement.$type === 'NamedImport');
      expect(namedImport).toMatchObject({ $type: 'NamedImport', name: 'init' });

      const dir = mkdtempSync(path.join(tmpdir(), 'eligian-init-import-'));
      try {
        writeFileSync(path.join(dir, 'a.html'), '<p>init import</p>');
        writeFileSync(path.join(dir, 'styles.css'), '#a {} #root {}');
        const sourceUri = path.join(dir, 'main.eligian');
        writeFileSync(sourceUri, source);
        const config = await Effect.runPromise(compile(source, { sourceUri }));
        expect(JSON.stringify(config.actions)).toContain('<p>init import</p>');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe('renderer as a name', () => {
    test.each([
      [
        'action renderer called from a timeline',
        `styles "./styles.css"
    action renderer [ selectElement("#a") ]
    timeline "t" in "#root" using raf { at 0s..1s renderer() }`,
      ],
      ['a parameter', program('action f(renderer) [ selectElement(renderer) ]')],
      [
        'a const',
        program(
          'const renderer = 1\naction f [ selectElement("#a") setOperationData({"v": @renderer}) ]'
        ),
      ],
      [
        'a for item',
        program(
          'action f [ for (renderer in [1, 2]) { selectElement("#a") setOperationData({"v": @@renderer}) } ]'
        ),
      ],
      [
        'an object key',
        program('action f [ selectElement("#a") setOperationData({ renderer: 1 }) ]'),
      ],
      [
        'a rendererOptions key',
        program(
          'action f [ selectElement("#a") setOperationData({ rendererOptions: { renderer: 1 } }) ]'
        ),
      ],
      ['a chain segment', program('action f [ selectElement("#a") log($operationdata.renderer) ]')],
    ])('%s', async (_name, source) => {
      const result = await compiled(source);
      expect(result.config).toBeDefined();
    });

    test('a named import validates and compiles', async () => {
      // The HTML import is read from disk relative to the source file, so the
      // compile runs on a real directory holding ./a.html.
      const source = program(
        'import renderer from \'./a.html\'\naction f [ selectElement("#a") setElementContent(@renderer) ]'
      );
      const { program: ast, errors } = await parseOk(source);
      expect(errors.map(e => e.message)).toEqual([]);
      const namedImport = ast.statements.find(statement => statement.$type === 'NamedImport');
      expect(namedImport).toMatchObject({ $type: 'NamedImport', name: 'renderer' });

      const dir = mkdtempSync(path.join(tmpdir(), 'eligian-renderer-import-'));
      try {
        writeFileSync(path.join(dir, 'a.html'), '<p>renderer import</p>');
        writeFileSync(path.join(dir, 'styles.css'), '#a {} #root {}');
        const sourceUri = path.join(dir, 'main.eligian');
        writeFileSync(sourceUri, source);
        const config = await Effect.runPromise(compile(source, { sourceUri }));
        expect(JSON.stringify(config.actions)).toContain('<p>renderer import</p>');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe('shader as a name', () => {
    test.each([
      [
        'action shader called from a timeline',
        `styles "./styles.css"
    action shader [ selectElement("#a") ]
    timeline "t" in "#root" using raf { at 0s..1s shader() }`,
      ],
      ['a parameter', program('action f(shader) [ selectElement(shader) ]')],
      [
        'a const',
        program(
          'const shader = 1\naction f [ selectElement("#a") setOperationData({"v": @shader}) ]'
        ),
      ],
      [
        'a for item',
        program(
          'action f [ for (shader in [1, 2]) { selectElement("#a") setOperationData({"v": @@shader}) } ]'
        ),
      ],
      [
        'an object key',
        program('action f [ selectElement("#a") setOperationData({ shader: 1 }) ]'),
      ],
      ['a chain segment', program('action f [ selectElement("#a") log($operationdata.shader) ]')],
    ])('%s', async (_name, source) => {
      const result = await compiled(source);
      expect(result.config).toBeDefined();
    });

    test('a named import validates and compiles', async () => {
      // The HTML import is read from disk relative to the source file, so the
      // compile runs on a real directory holding ./a.html.
      const source = program(
        'import shader from \'./a.html\'\naction f [ selectElement("#a") setElementContent(@shader) ]'
      );
      const { program: ast, errors } = await parseOk(source);
      expect(errors.map(e => e.message)).toEqual([]);
      const namedImport = ast.statements.find(statement => statement.$type === 'NamedImport');
      expect(namedImport).toMatchObject({ $type: 'NamedImport', name: 'shader' });

      const dir = mkdtempSync(path.join(tmpdir(), 'eligian-shader-import-'));
      try {
        writeFileSync(path.join(dir, 'a.html'), '<p>shader import</p>');
        writeFileSync(path.join(dir, 'styles.css'), '#a {} #root {}');
        const sourceUri = path.join(dir, 'main.eligian');
        writeFileSync(sourceUri, source);
        const config = await Effect.runPromise(compile(source, { sourceUri }));
        expect(JSON.stringify(config.actions)).toContain('<p>shader import</p>');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe('route, label and unlisted as names (spec 061)', () => {
    test.each([
      [
        'a const named route',
        program(
          'const route = 1\naction f [ selectElement("#a") setOperationData({"v": @route}) ]'
        ),
      ],
      [
        'a const named label',
        program(
          'const label = "x"\naction f [ selectElement("#a") setOperationData({"v": @label}) ]'
        ),
      ],
      [
        'a const named unlisted',
        program(
          'const unlisted = true\naction f [ selectElement("#a") setOperationData({"v": @unlisted}) ]'
        ),
      ],
      ['an action named route', program('action route [ selectElement("#a") ]')],
      [
        'an action named label called from a timeline',
        `styles "./styles.css"\naction label(selector: string, key: string) [ selectElement(selector) log(key) ]\ntimeline "t" in "#root" using raf { at 0s..1s label("#a", "k") }`,
      ],
      ['a parameter named route', program('action f(route) [ selectElement(route) ]')],
      [
        'an action named label called from an open range',
        `styles "./styles.css"\naction label(selector: string, key: string) [ selectElement(selector) log(key) ]\ntimeline "t" in "#root" using raf { at 5s.. label("#a", "k") }`,
      ],
    ])('%s', async (_name, source) => {
      const result = await compiled(source);
      expect(result.config).toBeDefined();
    });

    test('RESERVED_KEYWORDS are unchanged', () => {
      expect([...RESERVED_KEYWORDS].sort()).toEqual([
        'action',
        'break',
        'const',
        'continue',
        'else',
        'endable',
        'for',
        'if',
        'import',
        'on',
        'sequence',
        'stagger',
        'timeline',
      ]);
      expect([...VALIDATION_RESERVED_KEYWORDS].sort()).toEqual([
        'action',
        'break',
        'const',
        'continue',
        'else',
        'endable',
        'false',
        'for',
        'if',
        'import',
        'null',
        'on',
        'sequence',
        'stagger',
        'timeline',
        'true',
      ]);
    });
  });

  describe('to as a name (spec 061 phase 2)', () => {
    test.each([
      [
        'a const named to',
        program('const to = 1\naction f [ selectElement("#a") setOperationData({"v": @to}) ]'),
      ],
      [
        'an object key named to',
        program('action f [ selectElement("#a") setOperationData({ from: 0, to: 1 }) ]'),
      ],
      [
        'an action named to called from a timeline',
        `styles "./styles.css"\naction to() [ selectElement("#a") ]\ntimeline "t" in "#root" using raf { at 0s..1s to() }`,
      ],
      ['a parameter named to', program('action f(to) [ selectElement(to) ]')],
      ['a chain segment named to', program('action f [ selectElement("#a") log($scope.to) ]')],
      [
        'an event label named to used by a later event',
        `styles "./styles.css"\ntimeline "t" in "#root" using raf {\n  at 0s..1s as to [ selectElement("#a") ] [ selectElement("#a") ]\n  at to.end..3s [ selectElement("#a") ] [ selectElement("#a") ]\n}`,
      ],
    ])('%s', async (_name, source) => {
      const result = await compiled(source);
      expect(result.config).toBeDefined();
    });

    test('a named import named to parses', async () => {
      // Parser errors only: the missing file has an asset diagnostic of its own.
      const { program: ast } = await parseOk(program('import to from "./x.html"'));
      const namedImport = ast.statements.find(statement => statement.$type === 'NamedImport');
      expect(namedImport).toMatchObject({ $type: 'NamedImport', name: 'to' });
    });
  });

  describe('object keys and property-chain segments accept every keyword', () => {
    test('animate({ from: 1, to: 2 }, 5)', async () => {
      const result = await compiled(
        program('action f [ selectElement("#a") animate({ from: 1, to: 2 }, 5) ]')
      );
      const animate = result.config.actions[0].startOperations.find(
        op => op.systemName === 'animate'
      );
      expect(animate?.operationData?.animationProperties).toEqual({ from: 1, to: 2 });
    });

    test('reserved keywords as object keys', async () => {
      const result = await compiled(
        program(
          'action f [ selectElement("#a") setOperationData({ if: 1, for: 2, true: 3, null: 4, on: 5, const: 6 }) ]'
        )
      );
      expect(setDataProps(result)).toEqual({ if: 1, for: 2, true: 3, null: 4, on: 5, const: 6 });
    });

    test.each([
      ['$operationdata.html', '$operationdata.html'],
      ['$scope.currentItem.string', '$scope.currentItem.string'],
      ['$scope.currentItem.at', '$scope.currentItem.at'],
      ['$globaldata.if.for.true', '$globaldata.if.for.true'],
      ['@@currentItem.from', '$scope.currentItem.from'],
      ['@@event', '$scope.event'],
    ])('%s', async (source, expected) => {
      const result = await compiled(
        program(`action f [ selectElement("#a") setOperationData({"v": ${source}}) ]`)
      );
      expect(setDataProps(result)).toEqual({ v: expected });
    });
  });

  describe('reserved keywords stay reserved', () => {
    test.each(['if', 'for', 'const', 'true', 'null', 'action', 'on', 'timeline'])(
      'action f(%s) is a parse error',
      async name => {
        const { document } = await ctx.parseAndValidate(
          program(`action f(${name}) [ selectElement("#a") ]`)
        );
        expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
      }
    );
  });

  describe('time units keep their meaning', () => {
    test('stagger 200 ms items ... keeps ms as the delay unit', async () => {
      const { program: ast, errors } = await parseOk(`
        styles "./styles.css"
        action fadeIn(item) [ selectElement("#a") ]
        const items = ["a", "b"]
        timeline "t" in "#root" using raf {
          stagger 200 ms @items with fadeIn() for 1 s
        }
      `);
      expect(
        errors.filter(
          e => e.severity === DiagnosticSeverity.Error && /parse/i.test(messageText(e.message))
        )
      ).toEqual([]);
      const timeline = ast.statements.find(s => s.$type === 'Timeline');
      expect(timeline).toMatchObject({
        events: [{ $type: 'StaggerBlock', delay: { value: 200, unit: 'ms' } }],
      });
    });

    test('a time literal followed by an operation still parses in timelines', async () => {
      await parseOk(`
        styles "./styles.css"
        action fadeIn [ selectElement("#a") ]
        timeline "t" in "#root" using raf {
          at 0 s..5 s fadeIn()
        }
      `);
    });
  });

  describe('completion does not offer keyword names', () => {
    const completion = () => expectCompletion(ctx.services.Eligian);

    test('expression position offers no name keywords', async () => {
      await completion()({
        text: `
          action f(sel) [
            setElementContent(<|>)
          ]
        `,
        index: 0,
        assert: (completions: CompletionList) => {
          const labels = completions.items.map(i => i.label);
          for (const keyword of ['event', 'from', 'html', 'ms', 'scope', 'with']) {
            expect(labels).not.toContain(keyword);
          }
          expect(labels).toContain('sel');
        },
      });
    });

    test('object key position offers no keywords', async () => {
      await completion()({
        text: `
          action f [
            setData({ <|> })
          ]
        `,
        index: 0,
        assert: (completions: CompletionList) => {
          const labels = completions.items.map(i => i.label);
          for (const keyword of ['if', 'for', 'event', 'true', 'timeline']) {
            expect(labels).not.toContain(keyword);
          }
        },
      });
    });
  });
});
