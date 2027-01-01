/**
 * EligianDocumentValidator: registry codes on the built-in diagnostics
 * (spec 058 Phase 0: FR-004b, FR-005, FR-006, SC-016 unit part, SC-017).
 *
 * - Lexer and parser diagnostics carry the top-level code `syntax-error`; Langium's `data.code`
 *   (`lexing-error` / `parsing-error`) stays, so `stopAfterLexing/ParsingErrors` keeps working.
 * - Linking diagnostics carry `unresolved-reference` and keep Langium's `data`
 *   (`linking-error`, containerType, property, refText). Unresolved `OperationCall.operationName`
 *   references (built-in operations) still yield no linking diagnostic.
 */

import { AstUtils, DocumentValidator, EmptyFileSystem, type LangiumDocument } from 'langium';
import { parseHelper } from 'langium/test';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver-types';
import { createEligianServices } from '../eligian-module.js';
import { type EligianAstType, isOperationCall, type Program } from '../generated/ast.js';
import { messageText } from '../utils/diagnostic-message.js';
import { DIAGNOSTIC_CODES } from '../validators/codes.js';
import { createTestContext, type TestContext } from './test-helpers.js';

describe('EligianDocumentValidator codes', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** Parse (with linking, no validation), then run the document validator directly. */
  async function validate(
    src: string
  ): Promise<{ document: LangiumDocument<Program>; diagnostics: Diagnostic[] }> {
    const document = await ctx.parse(src);
    const diagnostics =
      await ctx.services.Eligian.validation.DocumentValidator.validateDocument(document);
    return { document, diagnostics };
  }

  function withDataCode(diagnostics: Diagnostic[], dataCode: string): Diagnostic[] {
    return diagnostics.filter(d => (d.data as { code?: string } | undefined)?.code === dataCode);
  }

  it('parse error: code syntax-error, data.code parsing-error', async () => {
    const { diagnostics } = await validate(`
      action broken( [
        wait(1)
      ]
    `);
    const parsing = withDataCode(diagnostics, DocumentValidator.ParsingError);
    expect(parsing.length).toBeGreaterThan(0);
    for (const d of parsing) {
      expect(d.code).toBe('syntax-error');
      expect((d.data as { code: string }).code).toBe('parsing-error');
    }
  });

  it('lexer error: syntax-error + lexing-error', async () => {
    const { diagnostics } = await validate(`
      action lexed() [
        wait(1)
      ]
      §
    `);
    const lexing = withDataCode(diagnostics, DocumentValidator.LexingError);
    expect(lexing.length).toBeGreaterThan(0);
    for (const d of lexing) {
      expect(d.code).toBe('syntax-error');
      expect((d.data as { code: string }).code).toBe('lexing-error');
    }
  });

  it('linking error: unresolved-reference, data kept', async () => {
    const { diagnostics } = await validate(`
      timeline "t" in "#c" using raf {
        at 0s..1s [ wait(1) ] [ wait(1) ]
        at nope.end..2s [ wait(1) ] [ wait(1) ]
      }
    `);
    const linking = diagnostics.filter(d => d.code === 'unresolved-reference');
    expect(linking).toHaveLength(1);
    const data = linking[0].data as {
      code?: string;
      containerType?: string;
      property?: string;
      refText?: string;
    };
    expect(data.code).toBe('linking-error');
    expect(data.containerType).toBeDefined();
    expect(data.property).toBeDefined();
    expect(data.refText).toBeDefined();
    expect(data.refText).toBe('nope');
  });

  it('unknown operation name: no linking diagnostic', async () => {
    const { document, diagnostics } = await validate(`
      timeline "t" in "#c" using raf {
        at 0s..1s notARealOperationName()
      }
    `);
    // The program really contains the unresolved OperationCall.operationName reference.
    const calls = AstUtils.streamAst(document.parseResult.value)
      .filter(isOperationCall)
      .filter(call => call.operationName.$refText === 'notARealOperationName')
      .toArray();
    expect(calls).toHaveLength(1);
    expect(withDataCode(diagnostics, DocumentValidator.LinkingError)).toEqual([]);
    expect(diagnostics.filter(d => d.code === 'unresolved-reference')).toEqual([]);
  });

  it('a throwing check yields validation-exception', async () => {
    // Own services instance: the throwing check must not leak into the shared test context.
    const services = createEligianServices(EmptyFileSystem);
    services.Eligian.validation.ValidationRegistry.register<EligianAstType>({
      Program: () => {
        throw new Error('boom');
      },
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const document = await parseHelper<Program>(services.Eligian)(`
        timeline "t" in "#c" using raf {
          at 0s..1s [ wait(1) ] [ wait(1) ]
        }
      `);
      const diagnostics =
        await services.Eligian.validation.DocumentValidator.validateDocument(document);
      const exception = diagnostics.filter(d =>
        messageText(d.message).startsWith('An error occurred during validation: boom')
      );
      expect(exception).toHaveLength(1);
      expect(exception[0].code).toBe('validation-exception');
      expect(DIAGNOSTIC_CODES.find(e => e.code === 'validation-exception')!.source).toBe(
        'validator'
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
