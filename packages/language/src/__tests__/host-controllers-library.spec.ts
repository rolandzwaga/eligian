/**
 * Host controllers in library actions: a library declares none, so the names are
 * checked by the programs that reach them, at the import entry.
 */
import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import {
  createTestContextWithMockFS,
  getErrors,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const unknownControllers = (document: LangiumDocument): Diagnostic[] =>
  getErrors(document).filter(
    d => (d.data as { code?: string } | undefined)?.code === 'unknown_controller'
  );

const library = (controller: string) =>
  `library lib\n\naction show [\n  attach()\n]\n\nprivate action attach [\n  selectElement("#bar")\n  addController("${controller}")\n]\n`;

const program = (extensions: string) =>
  `import { show } from "./lib.eligian"\n${extensions}\ntimeline "t" in "div" using raf {\n  at 0s..1s [\n    show()\n  ]\n}\n`;

describe('host controllers in library actions', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  /** A program and its library in a directory of their own (the workspace is shared). */
  const load = async (controller: string, extensions = '') => {
    counter += 1;
    const dir = `file:///host-controllers-lib-${counter}`;
    const documents = await setupDocuments(ctx, [
      { uri: `${dir}/lib.eligian`, content: library(controller) },
      { uri: `${dir}/main.eligian`, content: program(extensions) },
    ]);
    return {
      lib: documents.get(`${dir}/lib.eligian`)!,
      main: documents.get(`${dir}/main.eligian`)!,
    };
  };

  it('declared by the program: clean, in the library too', async () => {
    const { lib, main } = await load(
      'Scrubber',
      'extensions "./host.ts" { controller Scrubber() }'
    );

    expect(unknownControllers(main)).toEqual([]);
    expect(unknownControllers(lib)).toEqual([]);
  });

  it('not declared: at the import entry, with the declaration to add', async () => {
    const { main } = await load('Scrubber');

    const errors = unknownControllers(main);
    expect(errors).toHaveLength(1);
    expect(main.textDocument.getText(errors[0].range)).toBe('show');
    expect(errors[0].message).toContain("in action 'attach' (./lib.eligian)");
    expect(errors[0].message).toContain('controller Scrubber');
  });

  it('suggests a declared controller', async () => {
    const { main } = await load('Scruber', 'extensions "./host.ts" { controller Scrubber() }');

    expect(unknownControllers(main)[0].message).toContain('Did you mean: Scrubber?');
  });

  it('suggests an Eligius controller, and needs no declaration for one', async () => {
    const { main: misspelt } = await load('ProgressbarControler');
    expect(unknownControllers(misspelt)[0].message).toContain('ProgressbarController');

    const { main } = await load('ProgressbarController');
    expect(unknownControllers(main)).toEqual([]);
  });
});
