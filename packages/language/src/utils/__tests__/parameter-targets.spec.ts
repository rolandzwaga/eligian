/**
 * declaredParameterTargets: the parameter targets a program and the libraries
 * it imports declare through CanvasController, LottieController and CssParameterController calls
 * (spec 060 phase 1, FR-013, FR-029).
 */

import { AstUtils, URI } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createTestContext,
  createTestContextWithMockFS,
  setupDocuments,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { resolveLibraryPath } from '../../compiler/pipeline/library-loader.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import {
  isLibrary,
  isOperationCall,
  type OperationCall,
  type Program,
} from '../../generated/ast.js';
import type { LibraryResolver } from '../action-scope.js';
import { declaredParameterTargets } from '../parameter-targets.js';

/** The declaration of the renderer `Globe` the programs attach (spec 060 phase 3, FR-026). */
const GLOBE = 'extensions "./h.ts" {\n  renderer Globe\n}\n';

describe('declaredParameterTargets', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** The scope provider's resolver is private: resolve against the test workspace the same way. */
  const resolveLibrary: LibraryResolver = (fromUri, importPath) => {
    const value = ctx.services.shared.workspace.LangiumDocuments.getDocument(
      resolveLibraryPath(fromUri, importPath)
    )?.parseResult.value;
    return value && isLibrary(value) ? value : undefined;
  };

  /** A program in a directory of its own (the workspace is shared by every case). */
  const programOf = async (
    body: string,
    libraries: Record<string, string> = {}
  ): Promise<Program> => {
    counter += 1;
    const dir = `file:///targets-${counter}`;
    const docs = await setupDocuments(ctx, [
      ...Object.entries(libraries).map(([name, content]) => ({
        uri: `${dir}/${name}`,
        content,
      })),
      { uri: `${dir}/main.eligian`, content: body },
    ]);
    return docs.get(`${dir}/main.eligian`)!.parseResult.value as Program;
  };

  const timeline = (enter: string): string =>
    `timeline "t" in "#stage" using raf {\n  on enter [ ${enter} ]\n}`;

  it('literal targets of CanvasController and LottieController, sorted and unique', async () => {
    const program = await programOf(
      `${GLOBE}${timeline(
        [
          'selectElement("#a") addController("LottieController", "./a.json", "intro")',
          'selectElement("#b") addController("LottieController", "./a.json", "intro")',
          'selectElement("#c") addController("CanvasController", "Globe", "globe")',
        ].join(' ')
      )}`
    );

    const targets = declaredParameterTargets(program, resolveLibrary);

    expect(targets).toEqual({ names: ['globe', 'intro'], open: false });
    expect(Object.isFrozen(targets)).toBe(true);
  });

  it('the target of CssParameterController is its first argument', async () => {
    const program = await programOf(
      `${timeline('selectElement("#a") addController("CssParameterController", "race")')}`
    );

    expect(declaredParameterTargets(program, resolveLibrary)).toEqual({
      names: ['race'],
      open: false,
    });
  });

  it('PinnedLabelController never declares', async () => {
    const program = await programOf(
      timeline('selectElement("#a") addController("PinnedLabelController", "globe", [0, 0, 1])')
    );

    expect(declaredParameterTargets(program, resolveLibrary)).toEqual({
      names: [],
      open: false,
    });
  });

  it('a non-literal target opens the set', async () => {
    const program = await programOf(
      `action f(name) [ selectElement("#x") addController("LottieController", "./a.json", name) ]\n${timeline('f("intro")')}`
    );

    expect(declaredParameterTargets(program, resolveLibrary).open).toBe(true);
  });

  it('a missing target adds nothing', async () => {
    const program = await programOf(
      timeline('selectElement("#a") addController("LottieController", "./a.json")')
    );

    expect(declaredParameterTargets(program, resolveLibrary)).toEqual({
      names: [],
      open: false,
    });
  });

  it('a called host controller opens the set; a declared but uncalled one does not', async () => {
    const extensions = 'extensions "./host.ts" { controller Confetti(count: number) }';
    const called = await programOf(
      `${extensions}\n${timeline('selectElement("#a") addController("Confetti", 3)')}`
    );
    const uncalled = await programOf(`${extensions}\n${timeline('selectElement("#a")')}`);

    expect(declaredParameterTargets(called, resolveLibrary).open).toBe(true);
    expect(declaredParameterTargets(uncalled, resolveLibrary)).toEqual({
      names: [],
      open: false,
    });
  });

  it('libraries: transitive and private', async () => {
    const program = await programOf(`import { a1 } from "./a.eligian"\n${timeline('a1()')}`, {
      'a.eligian': 'library a\nimport { b1 } from "./b.eligian"\naction a1() [ b1() ]',
      'b.eligian': [
        'library b',
        'import { a1 } from "./a.eligian"',
        'private action deep() [ selectElement("#x") addController("LottieController", "./a.json", "deep") ]',
        'action b1() [ deep() ]',
      ].join('\n'),
    });

    const targets = declaredParameterTargets(program, resolveLibrary);

    expect(targets.names).toContain('deep');
    expect(targets.open).toBe(false);
  });

  it('an unresolved library contributes nothing', async () => {
    const program = await programOf(
      `import { gone } from "./missing.eligian"\n${timeline('gone()')}`
    );

    expect(declaredParameterTargets(program, resolveLibrary)).toEqual({
      names: [],
      open: false,
    });
  });
});

describe('EligianScopeProvider.getDeclaredParameterTargets', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  const scopeProvider = (): EligianScopeProvider =>
    ctx.services.Eligian.references.ScopeProvider as EligianScopeProvider;

  const timeline = (enter: string): string =>
    `timeline "t" in "#stage" using raf {\n  on enter [ ${enter} ]\n}`;

  /** The first operation call of `program`: a node inside it. */
  const firstCall = (program: Program): OperationCall =>
    AstUtils.streamAllContents(program).find(isOperationCall)!;

  /** A program (and its libraries) in a directory of its own. */
  const setup = async (body: string, libraries: Record<string, string> = {}) => {
    counter += 1;
    const dir = `file:///scope-targets-${counter}`;
    const docs = await setupDocuments(ctx, [
      ...Object.entries(libraries).map(([name, content]) => ({
        uri: `${dir}/${name}`,
        content,
      })),
      { uri: `${dir}/main.eligian`, content: body },
    ]);
    return { dir, program: docs.get(`${dir}/main.eligian`)!.parseResult.value as Program };
  };

  it('returns the set of the containing program', async () => {
    const { program } = await setup(
      timeline('selectElement("#a") addController("LottieController", "./a.json", "intro")')
    );

    const targets = scopeProvider().getDeclaredParameterTargets(firstCall(program));

    expect(targets.names).toContain('intro');
    expect(targets.open).toBe(false);
  });

  it('is cached per workspace state', async () => {
    const { program } = await setup(
      `${GLOBE}${timeline('selectElement("#a") addController("CanvasController", "Globe", "globe")')}`
    );
    const node = firstCall(program);

    const first = scopeProvider().getDeclaredParameterTargets(node);
    const second = scopeProvider().getDeclaredParameterTargets(program);

    expect(second).toBe(first);
  });

  it('a library edit reaches the program', async () => {
    const declaring = [
      'library lib',
      'action show() [ selectElement("#x") addController("LottieController", "./a.json", "fromlib") ]',
    ].join('\n');
    const { dir, program } = await setup(
      `import { show } from "./lib.eligian"\n${timeline('show()')}`,
      { 'lib.eligian': declaring }
    );
    expect(scopeProvider().getDeclaredParameterTargets(program).names).toContain('fromlib');

    const libUri = `${dir}/lib.eligian`;
    ctx.mockFs!.writeFile(libUri, 'library lib\naction show() [ selectElement("#x") ]');
    await ctx.services.shared.workspace.DocumentBuilder.update([URI.parse(libUri)], []);

    expect(scopeProvider().getDeclaredParameterTargets(program).names).not.toContain('fromlib');
  });
});
