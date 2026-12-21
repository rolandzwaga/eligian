/**
 * Spec 060 phase 4: a shader import's file on disk (FR-018, SC-008 language half).
 *
 * Real file URIs, so `checkAssetLoading` reads the disk: the programs sit next to
 * `__fixtures__/shader-assets/` (`globe.frag`, `styles.css` with `#stage`). A shader whose
 * file is missing is a `shader-import-error` on the import's path.
 */

import * as path from 'node:path';
import { GrammarUtils, type LangiumDocument, URI } from 'langium';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import type { NamedImport, Program } from '../generated/ast.js';
import {
  createTestContext,
  DiagnosticSeverity,
  setupCSSRegistry,
  type TestContext,
} from './test-helpers.js';

const FIXTURE = path.join(__dirname, '__fixtures__', 'shader-assets');
const fixtureUri = (name: string): string => URI.file(path.join(FIXTURE, name)).toString();
const CODE = 'shader-import-error';

/** The diagnostic's code, wherever the validator put it. */
const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;

describe('a missing shader file (spec 060 phase 4)', () => {
  let ctx: TestContext;
  let document: LangiumDocument<Program> | undefined;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, fixtureUri('styles.css'), { classes: [], ids: ['stage'] });
  });

  afterEach(() => {
    if (document) {
      ctx.services.shared.workspace.LangiumDocuments.deleteDocument(document.uri);
      document = undefined;
    }
  });

  async function validate(importPath: string): Promise<LangiumDocument<Program>> {
    const text = `styles "./styles.css"\nimport f from "${importPath}"\ntimeline "t" in "#stage" using raf {}`;
    document = await ctx.parse(text, { documentUri: fixtureUri('main.eligian') });
    ctx.services.Eligian.css.CSSRegistry.registerImports(document.uri.toString(), [
      fixtureUri('styles.css'),
    ]);
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    return document;
  }

  it('missing: one shader-import-error on the path', async () => {
    const doc = await validate('./missing.frag');
    const shaderErrors = (doc.diagnostics ?? []).filter(d => codeOf(d) === CODE);
    expect(shaderErrors).toHaveLength(1);
    const [diagnostic] = shaderErrors;
    expect(diagnostic.severity).toBe(DiagnosticSeverity.Error);
    expect(diagnostic.message).toContain('Asset file not found: ./missing.frag');

    const namedImport = doc.parseResult.value.statements.find(
      (statement): statement is NamedImport => statement.$type === 'NamedImport'
    );
    expect(namedImport).toBeDefined();
    const pathNode = GrammarUtils.findNodeForProperty(namedImport!.$cstNode, 'path');
    expect(diagnostic.range).toEqual(pathNode!.range);
  });

  it('present: none', async () => {
    const doc = await validate('./globe.frag');
    expect((doc.diagnostics ?? []).filter(d => codeOf(d) === CODE)).toEqual([]);
  });
});
