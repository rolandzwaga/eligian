/**
 * Host renderers used by library actions (spec 060 phase 3, FR-027; SC-025
 * language half, SC-004's library code-action case).
 *
 * A library declares no renderers: its CanvasController literals are checked
 * from every program that imports it, against that program's extensions
 * import, and reported at the import entry the action is reached through.
 * Its own file: library documents share the workspace.
 */

import type { LangiumDocument } from 'langium';
import { URI } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CodeAction, Diagnostic } from 'vscode-languageserver';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import { isProgram } from '../generated/ast.js';
import {
  createTestContextWithMockFS,
  getErrors,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

/** The diagnostic's code, wherever the validator put it. */
const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;

const byCode = (document: LangiumDocument, code: string): Diagnostic[] =>
  getErrors(document).filter(d => codeOf(d) === code);

const unknownRenderers = (document: LangiumDocument): Diagnostic[] =>
  byCode(document, 'unknown-renderer');

/** A library action attaching a CanvasController with `renderer`. */
const canvasAction = (header: string, renderer: string): string =>
  `${header} [\n  selectElement("#s")\n  addController("CanvasController", "${renderer}")\n]`;

const libWith = (aRenderer: string): string =>
  [
    'library lib',
    '',
    canvasAction('action a', aRenderer),
    '',
    canvasAction('action ok', 'Globe'),
    '',
    canvasAction('action unused', 'Moon'),
    '',
  ].join('\n');

const LIB = libWith('Glob');

const HOST = 'extensions "./h.ts" {\n  renderer Globe\n}\n';

/** A program importing `names` from `from`, its timeline calling `call`. */
const programOf = (names: string, call: string, host = HOST, from = './lib.eligian'): string =>
  `${host}import { ${names} } from "${from}"\n\ntimeline "t" in "div" using raf {\n  at 0s..1s [\n    ${call}\n  ]\n}\n`;

describe('library renderers from the importing program (spec 060 FR-027)', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  /** A program (and its libraries) in a directory of its own (the workspace is shared). */
  const setup = async (
    body: string,
    libraries: Record<string, string> = { 'lib.eligian': LIB }
  ) => {
    counter += 1;
    const dir = `file:///host-renderers-lib-${counter}`;
    const docs = await setupDocuments(ctx, [
      ...Object.entries(libraries).map(([name, content]) => ({
        uri: `${dir}/${name}`,
        content,
      })),
      { uri: `${dir}/main.eligian`, content: body },
    ]);
    return { dir, docs, program: docs.get(`${dir}/main.eligian`)! };
  };

  it('misspelt in an imported action', async () => {
    const { program } = await setup(programOf('a', 'a()'));

    const errors = unknownRenderers(program);
    expect(errors).toHaveLength(1);
    expect(program.textDocument.getText(errors[0].range)).toBe('a');
    expect(errors[0].message).toContain('Glob');
    expect(errors[0].message).toContain("'a'");
    expect(errors[0].message).toContain('Did you mean: Globe?');
  });

  it('declared: clean', async () => {
    const { program } = await setup(programOf('ok', 'ok()'));

    expect(unknownRenderers(program)).toHaveLength(0);
  });

  it('an unreached action is not checked', async () => {
    const { program: reached } = await setup(programOf('ok', 'ok()'));
    expect(getErrors(reached).filter(d => String(d.message).includes('Moon'))).toHaveLength(0);

    const { program } = await setup(programOf('ok, unused', 'ok()\n    unused()'));
    const errors = unknownRenderers(program);
    expect(errors).toHaveLength(1);
    expect(program.textDocument.getText(errors[0].range)).toBe('unused');
    expect(errors[0].message).toContain('Moon');
  });

  it('reached through a second import entry', async () => {
    const { program } = await setup(programOf('ok, a', 'ok()\n    a()'));

    const errors = unknownRenderers(program);
    expect(errors).toHaveLength(1);
    expect(program.textDocument.getText(errors[0].range)).toBe('a');
  });

  it('transitive: on the outer entry', async () => {
    const { program } = await setup(programOf('b', 'b()'), {
      'inner.eligian': `library inner\n\n${canvasAction('action deep', 'Glob')}\n`,
      'lib.eligian':
        'library lib\nimport { deep } from "./inner.eligian"\n\naction b [\n  deep()\n]\n',
    });

    const errors = unknownRenderers(program);
    expect(errors).toHaveLength(1);
    expect(program.textDocument.getText(errors[0].range)).toBe('b');
    expect(errors[0].message).toContain('deep');
    expect(errors[0].message).toContain('Glob');
  });

  it('no extensions import', async () => {
    const { program } = await setup(programOf('ok', 'ok()', ''));

    const errors = unknownRenderers(program);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('renderer Globe');
  });

  it('non-literal: only the library reports it', async () => {
    const { program, docs, dir } = await setup(programOf('c', 'c("Globe")'), {
      'lib.eligian':
        'library lib\n\naction c(r) [\n  selectElement("#s")\n  addController("CanvasController", r)\n]\n',
    });

    expect(unknownRenderers(program)).toHaveLength(0);
    expect(byCode(program, 'renderer-not-literal')).toHaveLength(0);
    expect(byCode(docs.get(`${dir}/lib.eligian`)!, 'renderer-not-literal')).toHaveLength(1);
  });

  it('import cycle terminates', async () => {
    const { program } = await setup(programOf('a', 'a()', HOST, './lib1.eligian'), {
      'lib1.eligian': `library lib1\nimport { y } from "./lib2.eligian"\n\naction a [\n  selectElement("#s")\n  addController("CanvasController", "Glob")\n  y()\n]\n`,
      'lib2.eligian': 'library lib2\nimport { a } from "./lib1.eligian"\n\naction y [\n  a()\n]\n',
    });

    expect(unknownRenderers(program)).toHaveLength(1);
  });

  it('one diagnostic per entry and name', async () => {
    const { program: twice } = await setup(programOf('a', 'a()'), {
      'inner.eligian': `library inner\n\n${canvasAction('action deep', 'Glob')}\n`,
      'lib.eligian':
        'library lib\nimport { deep } from "./inner.eligian"\n\naction a [\n  deep()\n  deep()\n]\n',
    });
    expect(unknownRenderers(twice)).toHaveLength(1);

    const { program: callees } = await setup(programOf('a', 'a()'), {
      'lib.eligian': [
        'library lib',
        '',
        canvasAction('private action p1', 'Glob'),
        '',
        canvasAction('private action p2', 'Glob'),
        '',
        'action a [\n  p1()\n  p2()\n]',
        '',
      ].join('\n'),
    });
    expect(unknownRenderers(callees)).toHaveLength(1);
  });

  it('empty literal in a library action', async () => {
    const { program } = await setup(programOf('a', 'a()'), { 'lib.eligian': libWith('') });

    expect(unknownRenderers(program)).toHaveLength(1);
  });

  it('unresolved library contributes nothing', async () => {
    const { program } = await setup(programOf('a', 'a()', HOST, './missing.eligian'));

    expect(unknownRenderers(program)).toHaveLength(0);
    expect(byCode(program, 'import_file_not_found')).toHaveLength(1);
  });

  it('a library edit revalidates the program', async () => {
    const { dir, program } = await setup(programOf('a', 'a()'));
    expect(unknownRenderers(program)).toHaveLength(1);

    const libUri = `${dir}/lib.eligian`;
    ctx.mockFs!.writeFile(libUri, libWith('Globe'));
    await ctx.services.shared.workspace.DocumentBuilder.update([URI.parse(libUri)], []);
    program.diagnostics =
      await ctx.services.Eligian.validation.DocumentValidator.validateDocument(program);

    expect(unknownRenderers(program)).toHaveLength(0);
  });

  it('no quick fix', async () => {
    const { program } = await setup(programOf('a', 'a()'));
    const diagnostics = unknownRenderers(program);
    expect(diagnostics).toHaveLength(1);

    const actions = (await ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(program, {
      textDocument: { uri: program.uri.toString() },
      range: diagnostics[0].range,
      context: { diagnostics },
    })) as CodeAction[] | undefined;

    expect((actions ?? []).filter(a => /renderer|Change to/i.test(a.title))).toEqual([]);
  });

  describe('libraryRendererUses', () => {
    const usesOf = (program: LangiumDocument): Array<[string, string, string, string]> => {
      const root = program.parseResult.value;
      if (!isProgram(root)) throw new Error('not a program');
      const scope = ctx.services.Eligian.references.ScopeProvider as EligianScopeProvider;
      return scope
        .getLibraryRendererUses(root)
        .map(u => [u.entry.action.$refText, u.action.name, u.renderer, u.libraryPath]);
    };

    it('alias entries', async () => {
      // `ActionImport: action=[ActionDefinition:ActionName] ('as' alias=ActionName)?`:
      // `$refText` is the original name, the alias is a property of its own
      const { program } = await setup(programOf('a as x', 'x()'));

      expect(usesOf(program)).toEqual([['a', 'a', 'Glob', './lib.eligian']]);
    });

    it('private callee inside the library', async () => {
      const { program } = await setup(programOf('a', 'a()'), {
        'lib.eligian': `library lib\n\n${canvasAction('private action deep', 'Glob')}\n\naction a [\n  deep()\n]\n`,
      });

      expect(usesOf(program)).toEqual([['a', 'deep', 'Glob', './lib.eligian']]);
    });
  });
});
