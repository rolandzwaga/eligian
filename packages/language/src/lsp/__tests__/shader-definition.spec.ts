/**
 * Spec 060 phase 4 (FR-019, SC-009): Go to Definition on a shader import's path opens the
 * file at 0:0; a missing file and other imports keep the default behaviour; `@f` goes to
 * the NamedImport through Langium's default provider.
 */

import * as path from 'node:path';
import { AstUtils, GrammarUtils, type LangiumDocument, URI } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LocationLink } from 'vscode-languageserver-types';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';
import { isNamedImport, type NamedImport, type Program } from '../../generated/ast.js';

const FIXTURE = path.join(__dirname, '..', '..', '__tests__', '__fixtures__', 'shader-assets');
const fixtureUri = (name: string): string => URI.file(path.join(FIXTURE, name)).toString();

const PROGRAM = `styles "./styles.css"
extensions "./host.ts" { renderer Globe }
import f from "./globe.frag"
import m from "./missing.frag"
import p from "./page.html"
init [ selectElement("#stage") addController("CanvasController", "Globe", "g", { a: @f }) ]
timeline "t" in "#stage" using raf {}`;

describe('Go to Definition on a shader import path (spec 060 phase 4)', () => {
  let ctx: TestContext;
  let document: LangiumDocument<Program>;

  beforeAll(async () => {
    ctx = createTestContext();
    document = await ctx.parse(PROGRAM, { documentUri: fixtureUri('main.eligian') });
  });

  /** The position `offset` characters into the first occurrence of `text`. */
  const at = (text: string, offset = 2) => {
    const index = PROGRAM.indexOf(text);
    expect(index).toBeGreaterThanOrEqual(0);
    return document.textDocument.positionAt(index + offset);
  };

  const definitions = async (text: string, offset = 2): Promise<LocationLink[] | undefined> =>
    (await ctx.services.Eligian.lsp.DefinitionProvider!.getDefinition(document, {
      textDocument: { uri: document.uri.toString() },
      position: at(text, offset),
    })) ?? undefined;

  const namedImport = (name: string): NamedImport =>
    AstUtils.streamAllContents(document.parseResult.value)
      .filter(isNamedImport)
      .find(imp => imp.name === name)!;

  it('path → the file at 0:0', async () => {
    const links = await definitions('"./globe.frag"');
    expect(links).toHaveLength(1);
    const [link] = links!;
    expect(link.targetUri).toBe(fixtureUri('globe.frag'));
    expect(link.targetRange.start).toEqual({ line: 0, character: 0 });
    const pathNode = GrammarUtils.findNodeForProperty(namedImport('f').$cstNode, 'path');
    expect(link.originSelectionRange).toEqual(pathNode!.range);
  });

  it('missing file: no shader link', async () => {
    const links = await definitions('"./missing.frag"');
    expect((links ?? []).some(link => link.targetUri.endsWith('missing.frag'))).toBe(false);
  });

  it('@f → the NamedImport', async () => {
    const links = await definitions('@f }', 1);
    const range = namedImport('f').$cstNode!.range;
    const inside = (links ?? []).filter(
      link =>
        link.targetUri === document.uri.toString() &&
        (link.targetRange.start.line > range.start.line ||
          (link.targetRange.start.line === range.start.line &&
            link.targetRange.start.character >= range.start.character)) &&
        (link.targetRange.end.line < range.end.line ||
          (link.targetRange.end.line === range.end.line &&
            link.targetRange.end.character <= range.end.character))
    );
    expect(inside.length).toBeGreaterThan(0);
  });

  it('an HTML import path is unchanged', async () => {
    const links = await definitions('"./page.html"');
    expect((links ?? []).some(link => link.targetUri === fixtureUri('page.html'))).toBe(false);
  });
});
