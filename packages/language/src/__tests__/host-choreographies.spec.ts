/**
 * Host choreographies and the host module's `setup` (Eligius 4.7).
 *
 * `choreography <Name>` declares a class the host module exports under
 * `choreographies`; `runChoreography` names one. `setup` declares that the
 * module exports a function that gets every engine before its `init()`.
 */
import { AstUtils, type LangiumDocument } from 'langium';
import { expectCompletion } from 'langium/test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompletionList, Diagnostic, Hover, MarkupContent } from 'vscode-languageserver';
import { isExtensionsImport } from '../generated/ast.js';
import {
  createTestContext,
  createTestContextWithMockFS,
  getErrors,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;
const byCode = (diagnostics: readonly Diagnostic[], code: string) =>
  diagnostics.filter(d => codeOf(d) === code);

const program = (declarations: string, operations: string, head = '') =>
  `extensions "./h.ts" { ${declarations} }\n${head}\ntimeline "t" in "div" using raf {\n  at 0s..1s target "div" [ ${operations} ]\n}\n`;

describe('choreography and setup declarations', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const errorsOf = async (source: string) => {
    const { document, diagnostics } = await ctx.parseAndValidate(source);
    expect(document.parseResult.parserErrors).toEqual([]);
    return diagnostics.filter(d => d.severity === 1);
  };

  it('parse among the other kinds', async () => {
    const document = await ctx.parse(
      program('operation a() renderer Globe choreography Orbit setup', 'runChoreography("Orbit")')
    );
    expect(document.parseResult.parserErrors).toEqual([]);
    const extensions = AstUtils.streamAst(document.parseResult.value).find(isExtensionsImport);
    expect(extensions?.declarations.map(d => d.$type)).toEqual([
      'HostOperation',
      'HostRenderer',
      'HostChoreography',
      'HostSetup',
    ]);
  });

  it('choreography and setup stay usable as names', async () => {
    const source =
      'action setup(choreography: string) [ selectElement(choreography) ]\ntimeline "t" in "div" using raf { at 0s..1s setup("div") }';
    expect(await errorsOf(source)).toEqual([]);
  });

  it('a declared choreography is clean, a misspelt one has a suggestion', async () => {
    expect(await errorsOf(program('choreography Orbit', 'runChoreography("Orbit")'))).toEqual([]);

    const [error, ...rest] = byCode(
      await errorsOf(program('choreography Orbit', 'runChoreography("Orbti")')),
      'unknown-choreography'
    );
    expect(rest).toEqual([]);
    expect(error.message).toContain('Orbti');
    expect(error.message).toContain('Did you mean: Orbit?');
  });

  it('no extensions import: the name is unknown', async () => {
    const source =
      'timeline "t" in "div" using raf { at 0s..1s target "div" [ runChoreography("Orbit") ] }';
    expect(byCode(await errorsOf(source), 'unknown-choreography')).toHaveLength(1);
  });

  it('names are shared with the other kinds and never built in; one setup', async () => {
    const clash = await errorsOf(program('renderer Orbit choreography Orbit', 'show()'));
    expect(clash.some(d => String(d.message).includes('Orbit'))).toBe(true);

    const builtIn = await errorsOf(program('choreography tween', 'tween({ opacity: 0 })'));
    expect(builtIn.some(d => String(d.message).includes('a choreography needs another name'))).toBe(
      true
    );

    const twice = await errorsOf(program('setup setup', 'tween({ opacity: 0 })'));
    expect(byCode(twice, 'duplicate_host_declaration')).toHaveLength(1);
  });

  it('completion offers the declared names', async () => {
    let labels: string[] = [];
    await expectCompletion(ctx.services.Eligian)({
      text: program('choreography Orbit choreography Burst', 'runChoreography(<|>)'),
      index: 0,
      assert: (completions: CompletionList) => {
        labels = completions.items.map(i => i.label);
      },
    });
    expect(labels).toEqual(expect.arrayContaining(['Orbit', 'Burst']));
  });

  it('hover on the name in a call', async () => {
    const source = program('choreography Orbit', 'runChoreography("Orbit")');
    const document = await ctx.parse(source);
    const hover = (await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument: { uri: document.uri.toString() },
      position: document.textDocument.positionAt(source.lastIndexOf('Orbit') + 1),
    })) as Hover | undefined;
    const text = (hover?.contents as MarkupContent | undefined)?.value ?? '';
    expect(text).toContain('Orbit');
    expect(text).toContain('./h.ts');
  });
});

describe('choreographies named in library actions', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  it('are checked against the importing program, at the import entry', async () => {
    const dir = 'file:///host-choreographies-lib';
    const main = (declared: string) =>
      program(`choreography ${declared}`, 'a()', 'import { a } from "./lib.eligian"');
    const documents = await setupDocuments(ctx, [
      {
        uri: `${dir}/lib.eligian`,
        content:
          'library lib\n\naction a [\n  selectElement("div")\n  runChoreography("Orbit")\n]\n',
      },
      { uri: `${dir}/main.eligian`, content: main('Burst') },
      { uri: `${dir}/clean.eligian`, content: main('Orbit') },
    ]);
    const unknown = (document: LangiumDocument) =>
      byCode(getErrors(document), 'unknown-choreography');

    const broken = documents.get(`${dir}/main.eligian`)!;
    expect(unknown(broken)).toHaveLength(1);
    expect(broken.textDocument.getText(unknown(broken)[0].range)).toBe('a');
    expect(unknown(documents.get(`${dir}/clean.eligian`)!)).toEqual([]);
  });
});
