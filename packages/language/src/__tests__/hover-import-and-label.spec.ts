/**
 * Regression tests for hover audit findings:
 * - #27: `locales "..."` default import must not hover as Import<media>
 * - #26: the dead buildLabelIDHover builder was removed; label IDs are hovered
 *   through buildControllerHover
 * Spec 060 phase 4 (FR-020, FR-021; SC-010): shader imports hover as
 * `Import<shader>` with the template name and the file's first 10 lines.
 */
import * as path from 'node:path';
import { EmptyFileSystem, type LangiumDocument, URI } from 'langium';
import { parseHelper } from 'langium/test';
import { afterEach, describe, expect, it } from 'vitest';
import { createEligianServices } from '../eligian-module.js';
import type { DefaultImport, NamedImport, Program } from '../generated/ast.js';
import * as hoverBuilders from '../hover/hover-builders.js';
import { buildImportHover } from '../hover/hover-builders.js';
import { hoverContentsText } from './test-helpers.js';

describe('buildImportHover', () => {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  const parse = parseHelper<Program>(services);

  async function firstImport(source: string): Promise<DefaultImport | NamedImport> {
    const doc = await parse(source);
    return doc.parseResult.value.statements.find(
      s => s.$type === 'DefaultImport' || s.$type === 'NamedImport'
    ) as DefaultImport | NamedImport;
  }

  it.each([
    ['layout "./l.html"', 'Import<html>'],
    ['styles "./s.css"', 'Import<css>'],
    ['provider "./v.mp4"', 'Import<media>'],
    ['locales "./labels.json"', 'Import<json>'],
  ])('shows the shared Typir mapping for `%s`', async (source, expected) => {
    const hover = buildImportHover(await firstImport(source));
    expect(hover).toBeDefined();
    expect(hoverContentsText(hover!.contents)).toContain(expected);
  });

  it('does not show Import<media> for locales', async () => {
    const hover = buildImportHover(await firstImport('locales "./labels.json"'));
    expect(hoverContentsText(hover!.contents)).not.toContain('Import<media>');
  });

  it('shows Import<json> for a named .json import', async () => {
    const hover = buildImportHover(await firstImport('import data from "./data.json"'));
    expect(hoverContentsText(hover!.contents)).toContain('Import<json>');
  });

  describe('buildImportHover fallback rows', () => {
    it.each([
      ['import v from "./a.mp4"', 'Import<media>'],
      ['import p from "./p.html"', 'Import<html>'],
      ['import h from "./p.htm"', 'Import<html>'],
      ['import o from "./a.ogg"', 'Import<media>'],
      ['import j from "./d.json"', 'Import<json>'],
      ['import x from "./a.xyz"', 'Import<unknown>'],
    ])('`%s` hovers as %s', async (source, expected) => {
      const hover = buildImportHover(await firstImport(source));
      expect(hoverContentsText(hover!.contents)).toContain(expected);
    });
  });

  it('a .frag import hovers as Import<shader> (inferAssetType first, spec 060 FR-021)', async () => {
    const hover = buildImportHover(await firstImport('import f from "./globe.frag"'));
    expect(hoverContentsText(hover!.contents)).toContain('Import<shader>');
  });
});

describe('shader hover (spec 060 phase 4)', () => {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  const parse = parseHelper<Program>(services);
  const FIXTURE = path.join(__dirname, '__fixtures__', 'shader-assets');
  const uri = URI.file(path.join(FIXTURE, 'main.eligian')).toString();
  let document: LangiumDocument<Program> | undefined;

  afterEach(() => {
    if (document) {
      services.shared.workspace.LangiumDocuments.deleteDocument(document.uri);
      document = undefined;
    }
  });

  /** The hover text at the first occurrence of `marker` in `source`, `delta` characters into it. */
  async function hoverAt(source: string, marker: string, delta: number): Promise<string> {
    document = await parse(source, { documentUri: uri });
    const position = document.textDocument.positionAt(source.indexOf(marker) + delta);
    const hover = await services.lsp.HoverProvider!.getHoverContent(document, {
      textDocument: { uri },
      position,
    });
    expect(hover).toBeDefined();
    return hoverContentsText(hover!.contents);
  }

  function expectShaderHead(text: string): void {
    expect(text).toContain('Import<shader>');
    expect(text).toContain('./globe.frag');
    expect(text).toContain('shader/globe.frag');
    expect(text.split('\n')).toContain('```glsl');
    expect(text).toContain('// shader line 01');
    expect(text).toContain('// shader line 10');
    expect(text).not.toContain('// shader line 11');
    expect(text).toContain('…');
  }

  it('import: heading, template, first 10 lines, …', async () => {
    const source = 'import f from "./globe.frag"\ntimeline "t" in "#stage" using raf {}';
    expectShaderHead(await hoverAt(source, 'import f', 'import '.length));
  });

  it('@f in rendererOptions: the same', async () => {
    const source = [
      'extensions "./host.ts" { renderer Globe }',
      'import f from "./globe.frag"',
      'init [',
      '  selectElement("#stage")',
      '  addController("CanvasController", "Globe", "g", { a: @f })',
      ']',
      'timeline "t" in "#stage" using raf {}',
    ].join('\n');
    expectShaderHead(await hoverAt(source, '@f', 1));
  });

  it('missing: File not found', async () => {
    const source = 'import m from "./missing.frag"\ntimeline "t" in "#stage" using raf {}';
    const text = await hoverAt(source, 'import m', 'import '.length);
    expect(text).toContain('Import<shader>');
    expect(text).toContain('shader/missing.frag');
    expect(text).toContain('File not found');
    expect(text).not.toContain('```');
  });
});

describe('buildLabelIDHover removal', () => {
  it('is no longer exported (it could never match)', () => {
    expect('buildLabelIDHover' in hoverBuilders).toBe(false);
  });
});
