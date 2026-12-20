/**
 * The program-level `init` block (spec 060 phase 2, FR-001, FR-004; SC-001, SC-004).
 *
 * `init [ start ops ] [ end ops ]?` is a program element; a `library` file cannot hold one.
 * At most one per program (FR-003, SC-003 validator half).
 */

import { Effect } from 'effect';
import { AstUtils, type LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver-protocol';
import { compile } from '../compiler/pipeline.js';
import { isInitBlock } from '../generated/ast.js';
import { selectElementFix } from '../lsp/select-element-fix.js';
import { messageText } from '../utils/diagnostic-message.js';
import { DUPLICATE_INIT_BLOCK_MESSAGE } from '../utils/program-helpers.js';
import { createTestContext, DiagnosticSeverity, type TestContext } from './test-helpers.js';

describe('init block', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const TIMELINE = '\ntimeline "t" in "#a" using raf { at 0s..1s [ selectElement("#a") ] }';

  it.each([
    ['init [ selectElement("#a") ] [ removeClass("x") ]', 1],
    ['init [ selectElement("#a") ]', 0],
  ])('parses with and without the end list: %s', async (block, endCount) => {
    const document = await ctx.parse(`${block}${TIMELINE}`);
    expect(document.parseResult.lexerErrors).toHaveLength(0);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    const blocks = AstUtils.streamAst(document.parseResult.value).filter(isInitBlock).toArray();
    expect(blocks).toHaveLength(1);
    expect(blocks[0].startOperations.length).toBe(1);
    expect(blocks[0].endOperations.length).toBe(endCount);
  });

  it('a library cannot hold one', async () => {
    const source = 'library lib\n init [ selectElement("#a") ]';
    const { document, diagnostics } = await ctx.parseAndValidate(source);
    const syntax = diagnostics.filter(d => d.code === 'syntax-error');
    expect(syntax.length).toBeGreaterThanOrEqual(1);
    const initLine = source.split('\n')[1];
    expect(syntax[0].range.start).toEqual({ line: 1, character: initLine.indexOf('init') });
    expect(AstUtils.streamAst(document.parseResult.value).filter(isInitBlock).toArray()).toEqual(
      []
    );
  });

  it('three blocks: two duplicate-init-block errors', async () => {
    const source = `init [ ]\ninit [ ]\ninit [ ]${TIMELINE}`;
    const { diagnostics } = await ctx.parseAndValidate(source);
    const duplicates = diagnostics.filter(d => d.data?.code === 'duplicate-init-block');
    expect(duplicates).toHaveLength(2);
    expect(duplicates.map(d => d.range.start)).toEqual([
      { line: 1, character: 0 },
      { line: 2, character: 0 },
    ]);
    for (const d of duplicates) {
      expect(d.message).toBe(DUPLICATE_INIT_BLOCK_MESSAGE);
    }
  });

  describe('control-flow pairing in both lists (FR-005, SC-006)', () => {
    const controlFlowCount = async (source: string): Promise<number> => {
      const { diagnostics } = await ctx.parseAndValidate(source);
      return diagnostics.filter(d => (d.code ?? d.data?.code) === 'control_flow').length;
    };

    it('the start list is checked like an on enter block', async () => {
      const init = await controlFlowCount(`init [ selectElement("#a") when(true) ]${TIMELINE}`);
      const lifecycle = await controlFlowCount(
        'timeline "t" in "#a" using raf { on enter [ selectElement("#a") when(true) ] at 0s..1s [ selectElement("#a") ] }'
      );
      expect(init).toBe(1);
      expect(init).toBe(lifecycle);
    });

    it('the end list is checked like an on leave block', async () => {
      const init = await controlFlowCount(
        `init [ selectElement("#a") ] [ forEach([1]) ]${TIMELINE}`
      );
      const lifecycle = await controlFlowCount(
        'timeline "t" in "#a" using raf { on leave [ forEach([1]) ] at 0s..1s [ selectElement("#a") ] }'
      );
      expect(init).toBe(1);
      expect(init).toBe(lifecycle);
    });
  });

  it('a missing selectedElement is reported and fixed (FR-011, SC-011)', async () => {
    const source = `init [ addClass("x") ]${TIMELINE}`;
    const { document, diagnostics } = await ctx.parseAndValidate(source);
    const missing = diagnostics.filter(d => (d.code ?? d.data?.code) === 'missing-dependency');
    expect(missing).toHaveLength(1);
    expect(messageText(missing[0].message)).toContain('selectedElement');
    expect(missing[0].range.start).toEqual({ line: 0, character: source.indexOf('addClass') });

    const result = await Effect.runPromise(Effect.result(compile(source)));
    expect(result._tag).toBe('Failure');
    if (result._tag !== 'Failure') return;
    // The document's validation runs first in the pipeline (pipeline/document-errors.ts)
    const error = result.failure as { _tag: string; location?: { line: number; column: number } };
    expect(error._tag).toBe('ValidationError');
    expect(error.location).toMatchObject({ line: 1, column: source.indexOf('addClass') + 1 });

    const fix = selectElementFix(document as LangiumDocument, missing[0] as Diagnostic);
    expect(fix?.title).toBe('Insert selectElement("")');
  });

  // FR-006, SC-005: the init lists are not in PLACEMENT_BY_OWNER, so the placement
  // check is default-deny there (frame-parameter-validator.ts)
  it.each([
    'init [ animateParameter("g", "p", 0, 1) ]',
    'init [ selectElement("#a") ] [ animateParameter("g", "p", 0, 1) ]',
    'init [ for (i in [1]) { animateParameter("g", "p", 0, 1) } ]',
    'init [ with "#a" { animateParameter("g", "p", 0, 1) } ]',
  ])('animateParameter in init is an error: %s', async block => {
    const { diagnostics } = await ctx.parseAndValidate(`${block}${TIMELINE}`);
    const withCode = (code: string) => diagnostics.filter(d => d.data?.code === code);
    expect(withCode('animate-parameter-placement')).toHaveLength(1);
    expect(withCode('animate-parameter-placement')[0].severity).toBe(DiagnosticSeverity.Error);
    expect(withCode('animate-parameter-in-end')).toHaveLength(0);
  });
});
