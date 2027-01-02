/**
 * The `navigate to route "<name>"` interaction (spec 061 phase 2): parsing,
 * `to` as a contextual keyword, the grammar comment that tells it apart from
 * `navigate "<timeline>"`, and the `route-unknown` check it shares with
 * `navigateToRoute(…)`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type AstNode,
  AstUtils,
  DocumentState,
  GrammarUtils,
  type LangiumDocument,
  URI,
} from 'langium';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import {
  type InteractionStatement,
  isInteractionStatement,
  isOperationCall,
  type Program,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import {
  createTestContext,
  createTestContextWithMockFS,
  DiagnosticSeverity,
  setupCSSRegistry,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

// Before anything parses: chevrotain-allstar reports a grammar ambiguity
// through console.log, on the first input that meets it.
const logSpy = vi.spyOn(console, 'log');
const warnSpy = vi.spyOn(console, 'warn');

afterAll(() => {
  logSpy.mockRestore();
  warnSpy.mockRestore();
});

/** A program with route `x`, timeline `Hub` and `body` in the `on enter` block. */
function program(body: string): string {
  return `styles "./s.css"
timeline "Main" in "#stage" using raf {
  route "x" at 0s
  on enter [ ${body} ]
  at 0s..2s [ selectElement("#stage") ] []
}
timeline "Hub" in "#hub" using raf {
  at 0s..5s [ selectElement("#hub") ] []
}`;
}

/** The `route-unknown` diagnostics among `diagnostics`. */
function unknownRoutes(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  return diagnostics.filter(
    d => (d.code ?? (d.data as { code?: string } | undefined)?.code) === 'route-unknown'
  );
}

describe('navigate to route: parsing', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function parseInteraction(body: string): Promise<InteractionStatement> {
    const { parseResult } = await ctx.parse(program(body));
    expect(parseResult.lexerErrors).toEqual([]);
    expect(parseResult.parserErrors).toEqual([]);
    const statement = AstUtils.streamAllContents(parseResult.value).find(isInteractionStatement);
    if (!statement) {
      throw new Error(`No InteractionStatement in: ${body}`);
    }
    return statement;
  }

  it.each([
    'on click "#a" navigate to route "x"',
    'on key "Home" navigate to route "x"',
    'on key "n" in "#panel" navigate to route "x"',
  ])('%s', async source => {
    const statement = await parseInteraction(source);

    expect(statement.verb).toBe('navigate');
    expect(statement.routeName).toBe('x');
    expect(statement.target).toBeUndefined();
  });

  it('navigate "<timeline>" is unchanged', async () => {
    const plain = await parseInteraction('on click "#a" navigate "Hub"');
    expect(plain.target).toBe('Hub');
    expect(plain.routeName).toBeUndefined();
    expect(plain.position).toBeUndefined();

    const positioned = await parseInteraction('on click "#a" navigate "Hub" at 2s');
    expect(positioned.target).toBe('Hub');
    expect(positioned.routeName).toBeUndefined();
    expect(positioned.position).toBeDefined();
  });

  it.each([
    'on click "#a" navigate to route "x" at 5s',
    'on click "#a" navigate to "x"',
    // The `]` of the `on enter` block follows `route`
    'on click "#a" navigate to route',
  ])('is a one-line parse error: %s', async source => {
    const { parseResult } = await ctx.parse(program(source));

    expect(parseResult.parserErrors.length).toBeGreaterThanOrEqual(1);
    expect(parseResult.parserErrors.every(error => !error.message.includes('\n'))).toBe(true);
  });

  it.each([
    {
      name: 'an action, called',
      source: `action to() [ selectElement("#a") ]
timeline "Main" in "#stage" using raf {
  at 0s..2s to()
}`,
    },
    {
      name: 'a constant',
      source: `const to = 1
action f() [ setOperationData({"v": @to}) ]`,
    },
    {
      name: 'a parameter',
      source: 'action f(to) [ selectElement(to) ]',
    },
  ])('to stays usable as the name of $name', async ({ source }) => {
    const { parseResult } = await ctx.parse(source);

    expect(parseResult.lexerErrors).toEqual([]);
    expect(parseResult.parserErrors).toEqual([]);
  });

  it('the InteractionStatement comment documents both histories', () => {
    const grammar = readFileSync(
      fileURLToPath(new URL('../eligian.langium', import.meta.url)),
      'utf8'
    ).replace(/\r\n/g, '\n');
    const beforeRule = grammar.slice(0, grammar.indexOf('\nInteractionStatement:'));
    expect(beforeRule.endsWith('*/')).toBe(true);
    const comment = beforeRule.slice(beforeRule.lastIndexOf('/**'));

    expect(comment).toContain('navigate to route');
    expect(comment).toContain('replace');
    expect(comment).toMatch(/push|Back/);
    expect(comment).toMatch(/starts|play state/);
  });

  // Last: it reads what every parse above logged.
  it('no ambiguity is logged (FR-004, C-12)', () => {
    // In production mode Langium installs a no-op logger, and this would pass blindly
    expect(ctx.services.Eligian.LanguageMetaData.mode).toBe('development');

    const ambiguities = [...logSpy.mock.calls, ...warnSpy.mock.calls].filter(args =>
      args.some(arg => /ambigu/i.test(String(arg)))
    );
    expect(ambiguities).toEqual([]);
  });
});

describe('route-unknown', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['a'] });
  });

  const ROUTES = 'route "intro" at 0s\n  route "chapter-2" at 1s';
  const EVENT = 'at 0s..2s [ selectElement("#a") ] []';

  /** `prelude`, then one timeline with `routes` and `body`. */
  const source = (body: string, prelude = '', routes = ROUTES): string =>
    `styles "./styles.css"
${prelude}
timeline "Main" in "#a" using raf {
  ${routes}
  ${body}
}`;

  const onEnter = (statement: string): string => `on enter [ ${statement} ]\n  ${EVENT}`;

  async function validate(
    code: string
  ): Promise<{ program: Program; unknown: readonly Diagnostic[] }> {
    const { document, program, diagnostics } = await ctx.parseAndValidate(code);
    expect(document.parseResult.parserErrors).toEqual([]);
    return { program, unknown: unknownRoutes(diagnostics) };
  }

  /** The range of the first argument of the program's `navigateToRoute` call. */
  function argumentRange(program: Program) {
    const call = AstUtils.streamAllContents(program)
      .filter(isOperationCall)
      .find(node => getOperationCallName(node) === 'navigateToRoute');
    const range = call?.args[0]?.$cstNode?.range;
    if (!range) throw new Error('No navigateToRoute argument in the program');
    return range;
  }

  it.each(['on click "#a" navigate to route "chapter-2"', 'navigateToRoute("intro")'])(
    'is not reported for a declared route: %s',
    async statement => {
      const { unknown } = await validate(source(onEnter(statement)));

      expect(unknown).toEqual([]);
    }
  );

  it('is one error on the name of the route form, with a suggestion', async () => {
    const { program, unknown } = await validate(
      source(onEnter('on click "#a" navigate to route "chapter2"'))
    );

    const statement = AstUtils.streamAllContents(program).find(isInteractionStatement);
    expect(unknown).toHaveLength(1);
    expect(unknown[0].severity).toBe(DiagnosticSeverity.Error);
    expect(unknown[0].range).toEqual(
      GrammarUtils.findNodeForProperty(statement?.$cstNode, 'routeName')!.range
    );
    expect(unknown[0].message).toMatch(/Did you mean: 'chapter-2'/);
  });

  const CALL = 'navigateToRoute("chapter2")';

  it.each([
    {
      place: 'a named action called from an event',
      code: source('at 0s..2s go()', `action go() [ ${CALL} ]`),
    },
    { place: 'a timeline event', code: source(`at 0s..2s [ ${CALL} ] []`) },
    { place: 'an on enter block', code: source(onEnter(CALL)) },
    { place: 'an init block', code: source(EVENT, `init [ ${CALL} ] [ selectElement("#a") ]`) },
    {
      place: 'an event action',
      code: source(EVENT, `on event "x" action go() [ ${CALL} ]`),
    },
  ])('is one error on the argument of navigateToRoute in $place', async ({ code }) => {
    const { program, unknown } = await validate(code);

    expect(unknown).toHaveLength(1);
    expect(unknown[0].severity).toBe(DiagnosticSeverity.Error);
    expect(unknown[0].range).toEqual(argumentRange(program));
  });

  it('shows the declaration form when the program has no routes', async () => {
    const { unknown } = await validate(
      source(onEnter('on click "#a" navigate to route "a"'), '', '')
    );

    expect(unknown).toHaveLength(1);
    expect(unknown[0].message).toContain('route "<name>" at <time>');
  });

  it('checks a name that an action parameter takes to navigateToRoute (spec 070)', async () => {
    const { unknown } = await validate(
      source('at 0s..2s go("nope")', 'action go(name) [ navigateToRoute(name) ]')
    );

    expect(unknown.map(({ message }) => message)).toEqual([
      expect.stringContaining("Unknown route 'nope'"),
    ]);
  });

  it('checks the value of a constant, on the reference', async () => {
    const { program, unknown } = await validate(
      source(onEnter('navigateToRoute(@r)'), 'const r = "nope"')
    );

    expect(unknown).toHaveLength(1);
    expect(unknown[0].range).toEqual(argumentRange(program));
    expect(unknown[0].message).toContain("'nope'");
    expect(unknown[0].message).toContain('(the value of @r)');
  });

  // The value the compiler inlines, not only a literal (FR-028 a)
  it.each([
    { prelude: 'const r = "no" + "pe"', value: 'nope' },
    { prelude: 'const p = "chapter"\nconst r = @p + "2"', value: 'chapter2' },
    { prelude: 'const n = 1 + 2\nconst p = "chapter-" + @n\nconst r = @p', value: 'chapter-3' },
  ])('checks the value of a constant expression: $prelude', async ({ prelude, value }) => {
    const { program, unknown } = await validate(source(onEnter('navigateToRoute(@r)'), prelude));

    expect(unknown).toHaveLength(1);
    expect(unknown[0].range).toEqual(argumentRange(program));
    expect(unknown[0].message).toContain(`'${value}' (the value of @r)`);
  });

  it.each([
    { argument: '"no" + "pe"', prelude: '', value: 'nope' },
    { argument: '@p + "2"', prelude: 'const p = "chapter"', value: 'chapter2' },
  ])('checks a computed argument: $argument', async ({ argument, prelude, value }) => {
    const { program, unknown } = await validate(
      source(onEnter(`navigateToRoute(${argument})`), prelude)
    );

    expect(unknown).toHaveLength(1);
    expect(unknown[0].range).toEqual(argumentRange(program));
    expect(unknown[0].message).toContain(`Unknown route '${value}'.`);
  });

  it.each(['"chapter" + "-2"', '1 + 2'])(
    'is not reported for a computed argument without an unknown name: %s',
    async argument => {
      const { unknown } = await validate(source(onEnter(`navigateToRoute(${argument})`)));

      expect(unknown).toEqual([]);
    }
  );

  it('checks the constant a reference links to, not the program constant it shadows', async () => {
    const { unknown } = await validate(
      source(
        'at 0s..2s go()',
        'const r = "intro"\naction go() [ const r = "no" + "pe" navigateToRoute(@r) ]'
      )
    );

    expect(unknown).toHaveLength(1);
    expect(unknown[0].message).toContain("'nope'");
  });

  it.each([
    'const r = "intro"',
    'const r = "chapter" + "-2"',
    // No string at compile time: nothing to compare
    'const r = @q\nconst q = @r',
    'const r = 1 + 2',
  ])('is not reported for a constant without an unknown name: %s', async prelude => {
    const { unknown } = await validate(source(onEnter('navigateToRoute(@r)'), prelude));

    expect(unknown).toEqual([]);
  });

  it('does not fail while the constant has no value yet (partial AST)', async () => {
    const { diagnostics } = await ctx.parseAndValidate(
      source(EVENT, 'action go() [ navigateToRoute(@r) ]\nconst r =')
    );

    expect(unknownRoutes(diagnostics)).toEqual([]);
    expect(
      diagnostics.filter(d => /error occurred during validation/i.test(String(d.message)))
    ).toEqual([]);
  });
});

describe('route-unknown in libraries', () => {
  let ctx: TestContext;
  let directory = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  const LIBRARY = `library lib
action go() [
  on click "#a" navigate to route "x"
  navigateToRoute("x")
]
action other() [ selectElement("#a") ]
action outer() [ go() ]
`;

  /** A program that imports `action`, declares `route` and runs `body` in its `on enter` block. */
  const importing = (action: string, route: string, body = `${action}()`): string =>
    `import { ${action} } from "./lib.eligian"
timeline "Main" in "#a" using raf {
  route "${route}" at 0s
  on enter [ ${body} ]
  at 0s..2s [ selectElement("#a") ] []
}`;

  const MESSAGE =
    /^Unknown route 'x' \(this library is imported by [^)]*main\.eligian, where no route has that name\)\. Did you mean: 'y'\?$/;

  /** The `route-unknown` diagnostics of `library`, built with `programs` in a directory of its own. */
  async function validateLibrary(
    programs: Record<string, string>,
    library = LIBRARY
  ): Promise<{ unknown: readonly Diagnostic[]; library: AstNode }> {
    directory += 1;
    const dir = `file:///route-lib-${directory}`;
    const docs = await setupDocuments(ctx, [
      { uri: `${dir}/lib.eligian`, content: library },
      ...Object.entries(programs).map(([file, content]) => ({ uri: `${dir}/${file}`, content })),
    ]);
    for (const document of docs.values()) {
      expect(document.parseResult.parserErrors).toEqual([]);
    }
    const document = docs.get(`${dir}/lib.eligian`)!;
    return {
      unknown: unknownRoutes(document.diagnostics ?? []),
      library: document.parseResult.value,
    };
  }

  /** One error on the verb's name and one on the call's argument, both from `main.eligian` only. */
  function expectBothUnknown(result: { unknown: readonly Diagnostic[]; library: AstNode }): void {
    const { unknown, library } = result;
    const statement = AstUtils.streamAllContents(library).find(isInteractionStatement);
    const call = AstUtils.streamAllContents(library)
      .filter(isOperationCall)
      .find(node => getOperationCallName(node) === 'navigateToRoute');
    const byLine = [...unknown].sort((a, b) => a.range.start.line - b.range.start.line);

    expect(byLine.map(d => d.range)).toEqual([
      GrammarUtils.findNodeForProperty(statement?.$cstNode, 'routeName')!.range,
      call!.args[0].$cstNode!.range,
    ]);
    for (const diagnostic of unknown) {
      expect(diagnostic.severity).toBe(DiagnosticSeverity.Error);
      expect(diagnostic.message).toMatch(MESSAGE);
    }
  }

  it('is not reported in a library no program imports', async () => {
    const { unknown } = await validateLibrary({});

    expect(unknown).toEqual([]);
  });

  it('is not reported when the importing program declares the route', async () => {
    const { unknown } = await validateLibrary({ 'main.eligian': importing('go', 'x') });

    expect(unknown).toEqual([]);
  });

  it('is one error per literal when the importing program has no such route', async () => {
    expectBothUnknown(await validateLibrary({ 'main.eligian': importing('go', 'y') }));
  });

  it.each([
    { second: 'imports only another action', content: importing('other', 'z') },
    { second: 'declares the route', content: importing('go', 'x') },
  ])('is not changed by a second program that $second', async ({ content }) => {
    const result = await validateLibrary({
      'main.eligian': importing('go', 'y'),
      'second.eligian': content,
    });

    expectBothUnknown(result);
    expect(result.unknown.some(d => String(d.message).includes('second.eligian'))).toBe(false);
  });

  it('names every program that lacks the route, sorted, and suggests from all of them', async () => {
    const { unknown } = await validateLibrary({
      'main.eligian': importing('go', 'z'),
      'intro/main.eligian': importing('go', 'y').replace('./lib.eligian', '../lib.eligian'),
    });

    expect(unknown).toHaveLength(2);
    for (const { message } of unknown) {
      expect(message).toBe(
        "Unknown route 'x' (this library is imported by intro/main.eligian, main.eligian, where no route has that name). Did you mean: 'y', 'z'?"
      );
    }
  });

  it('is reported in an action reached through another library action', async () => {
    expectBothUnknown(await validateLibrary({ 'main.eligian': importing('outer', 'y') }));
  });

  it('is reported in an imported action that is not called', async () => {
    expectBothUnknown(
      await validateLibrary({ 'main.eligian': importing('go', 'y', 'selectElement("#a")') })
    );
  });

  it('checks the value of a local constant, on the reference', async () => {
    const { unknown } = await validateLibrary(
      { 'main.eligian': importing('go', 'y') },
      `library lib
action go() [
  const r = "x"
  navigateToRoute(@r)
]
`
    );

    expect(unknown.map(d => d.message)).toEqual([
      "Unknown route 'x' (the value of @r) (this library is imported by main.eligian, where no route has that name). Did you mean: 'y'?",
    ]);
  });

  describe('follows an edit of the importing program', () => {
    /**
     * Only the interaction form: a call to a built-in operation is an unresolved
     * action reference, and Langium relinks a document with one on every update,
     * which would hide a missing revalidation.
     */
    const VERB_LIBRARY = `library lib
action go() [ on click "#a" navigate to route "x" ]
`;

    /** A program that imports nothing. */
    const WITHOUT_IMPORT = importing('go', 'y', 'selectElement("#a")').replace(/^import .*\n/, '');

    /** `main.eligian` with `content` and the library, both built and validated. */
    async function setup(content: string): Promise<{ mainUri: URI; library: LangiumDocument }> {
      directory += 1;
      const dir = `file:///route-lib-${directory}`;
      const docs = await setupDocuments(ctx, [
        { uri: `${dir}/lib.eligian`, content: VERB_LIBRARY },
        { uri: `${dir}/main.eligian`, content },
      ]);
      const library = docs.get(`${dir}/lib.eligian`)!;
      expect(library.references.filter(reference => reference.error)).toEqual([]);
      return { mainUri: URI.parse(`${dir}/main.eligian`), library };
    }

    /** Rewrite the program and run what the language server runs for the change, nothing else. */
    async function rewrite(mainUri: URI, content: string): Promise<void> {
      ctx.mockFs!.writeFile(mainUri, content);
      await ctx.services.shared.workspace.DocumentBuilder.update([mainUri], []);
    }

    /** The `route-unknown` diagnostics the last build left on the library. */
    function unknownIn(library: LangiumDocument): Diagnostic[] {
      // Diagnostics that were reset but not computed again must not pass for "none"
      expect(library.state).toBe(DocumentState.Validated);
      expect(library.diagnostics).toBeDefined();
      return unknownRoutes(library.diagnostics ?? []);
    }

    it('a program edit revalidates the library', async () => {
      const { mainUri, library } = await setup(importing('go', 'y'));
      expect(unknownIn(library)).toHaveLength(1);

      await rewrite(mainUri, importing('go', 'x'));
      expect(unknownIn(library)).toEqual([]);

      await rewrite(mainUri, importing('go', 'y'));
      expect(unknownIn(library)).toHaveLength(1);
    });

    it('a program that removes its import clears the library diagnostic', async () => {
      const { mainUri, library } = await setup(importing('go', 'y'));
      expect(unknownIn(library)).toHaveLength(1);

      await rewrite(mainUri, WITHOUT_IMPORT);

      expect(unknownIn(library)).toEqual([]);
    });

    it('a program that adds the import gives the library its route-unknown', async () => {
      const { mainUri, library } = await setup(WITHOUT_IMPORT);
      expect(unknownIn(library)).toEqual([]);

      await rewrite(mainUri, importing('go', 'y'));

      expect(unknownIn(library)).toHaveLength(1);
    });

    it('deleting the importing program clears the library diagnostic', async () => {
      const { mainUri, library } = await setup(importing('go', 'y'));
      expect(unknownIn(library)).toHaveLength(1);

      ctx.mockFs!.deleteFile(mainUri);
      await ctx.services.shared.workspace.DocumentBuilder.update([], [mainUri]);

      expect(unknownIn(library)).toEqual([]);
    });
  });
});
