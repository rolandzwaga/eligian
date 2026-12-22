/**
 * Spec 061 phase 4 (FR-043; SC-014): a `data-route` of the layout that names no
 * route of the program, where a `NavigationController` makes a menu of it.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import {
  createTestContext,
  createTestContextWithMockFS,
  DiagnosticSeverity,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const LAYOUT_URI = 'file:///route-menu/layout.html';
const MENU = 'addController("NavigationController", true)';

const withCode = (diagnostics: readonly Diagnostic[] = [], code: string): Diagnostic[] =>
  diagnostics.filter(d => (d.code ?? (d.data as { code?: string } | undefined)?.code) === code);

const unknownRoutes = (diagnostics?: readonly Diagnostic[]): Diagnostic[] =>
  withCode(diagnostics, 'route-menu-unknown-route');

/** A layout with a card per name, `data-route` written as given. */
const cards = (...names: string[]): string =>
  `<div id="stage"><ul id="cards">${names.map(name => `<li data-route="${name}">x</li>`).join('')}</ul></div>`;

interface MenuProgram {
  /** The `route` lines of the timeline. */
  routes?: string;
  /** The operation in the `with "#cards"` block of `on enter`. */
  call?: string;
  /** What stands before the timeline. */
  prelude?: string;
}

const menuProgram = ({
  routes = 'route "hub" at 0s route "one" at 1s',
  call = MENU,
  prelude = 'layout "./layout.html"',
}: MenuProgram = {}): string => `${prelude}
timeline "Main" in "#stage" using raf {
  ${routes}
  on enter [ with "#cards" { ${call} } ]
  at 0s..2s [ selectElement("#stage") ] []
}`;

describe('route-menu-unknown-route (spec 061 phase 4)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** Gives the layout file the text `content`, as the language server does after an edit. */
  function editLayout(content: string): void {
    ctx.services.Eligian.html.HTMLRegistry.updateHTMLFile(LAYOUT_URI, { content, errors: [] });
  }

  /** Validates `program`; with a `layout`, its document imports that text through the registry. */
  async function validate(program: MenuProgram, layout?: string) {
    const document = await ctx.parse(menuProgram(program));
    expect(document.parseResult.parserErrors).toEqual([]);
    if (layout !== undefined) {
      ctx.services.Eligian.html.HTMLRegistry.registerImports(document.uri.toString(), LAYOUT_URI);
      editLayout(layout);
    }
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    return document;
  }

  it('is one warning on the call, with the name and the known routes', async () => {
    const document = await validate({}, cards('hub', 'tow'));
    const found = unknownRoutes(document.diagnostics);

    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe(DiagnosticSeverity.Warning);
    expect(document.textDocument.getText(found[0].range)).toBe(MENU);
    expect(found[0].message).toContain('data-route="tow"');
    expect(found[0].message).toContain("Known routes: 'hub', 'one'.");
  });

  it('suggests a similar route', async () => {
    const { diagnostics } = await validate(
      { routes: 'route "introduction" at 0s route "chapter-one" at 1s' },
      cards('chapter-on')
    );
    const found = unknownRoutes(diagnostics);

    expect(found).toHaveLength(1);
    expect(found[0].message).toMatch(/Did you mean: 'chapter-one'\?$/);
  });

  it('suggests nothing when no route is similar', async () => {
    const { diagnostics } = await validate({}, cards('chapter-nine'));

    expect(unknownRoutes(diagnostics)).toHaveLength(1);
    expect(unknownRoutes(diagnostics)[0].message).not.toContain('Did you mean');
  });

  it.each([
    { name: 'a name with a space, compared as written', names: [' one'], expected: 1 },
    { name: 'an empty name', names: [''], expected: 1 },
    { name: 'one unknown name on two elements', names: ['tow', 'tow'], expected: 1 },
    { name: 'two unknown names', names: ['tow', 'three'], expected: 2 },
  ])('$name gives $expected', async ({ names, expected }) => {
    const { diagnostics } = await validate({}, cards(...names));

    expect(unknownRoutes(diagnostics)).toHaveLength(expected);
  });

  it.each<{ name: string; program: MenuProgram; layout?: string }>([
    {
      name: 'the name of an unlisted route',
      program: { routes: 'route "hub" at 0s unlisted route "one" at 1s' },
      layout: cards('hub', 'one'),
    },
    {
      name: 'a layout without data-route',
      program: {},
      layout: '<ul id="cards"></ul>',
    },
    {
      name: 'a program without a NavigationController',
      program: { call: 'addClass("x")' },
      layout: cards('tow'),
    },
    { name: 'a program without a layout import', program: { prelude: '' } },
    { name: 'a layout that cannot be read', program: {} },
  ])('is not reported for $name', async ({ program, layout }) => {
    const { diagnostics } = await validate(program, layout);

    expect(unknownRoutes(diagnostics)).toEqual([]);
  });

  it('a program without routes gets only navigation-controller-without-routes', async () => {
    const { diagnostics } = await validate({ routes: '' }, cards('tow'));

    expect(withCode(diagnostics, 'navigation-controller-without-routes')).toHaveLength(1);
    expect(unknownRoutes(diagnostics)).toEqual([]);
  });

  it('is not reported in a library', async () => {
    const libraryContext = createTestContextWithMockFS();
    const libraryUri = 'file:///route-menu/lib.eligian';
    const mainUri = 'file:///route-menu/main.eligian';
    const { HTMLRegistry } = libraryContext.services.Eligian.html;
    for (const uri of [libraryUri, mainUri]) HTMLRegistry.registerImports(uri, LAYOUT_URI);
    HTMLRegistry.updateHTMLFile(LAYOUT_URI, { content: cards('tow'), errors: [] });

    const documents = await setupDocuments(libraryContext, [
      {
        uri: libraryUri,
        content: `library lib\naction menu() [ with "#cards" { ${MENU} } ]`,
      },
      {
        uri: mainUri,
        content: menuProgram({
          call: 'menu()',
          prelude: 'layout "./layout.html"\nimport { menu } from "./lib.eligian"',
        }),
      },
    ]);

    for (const document of documents.values()) {
      expect(document.parseResult.parserErrors).toEqual([]);
      expect(document.diagnostics).toBeDefined();
      expect(unknownRoutes(document.diagnostics)).toEqual([]);
    }
  });

  it('follows an edit of the layout', async () => {
    const document = await validate({}, cards('tow'));
    expect(unknownRoutes(document.diagnostics)).toHaveLength(1);

    editLayout(cards('one'));
    const validator = ctx.services.Eligian.validation.DocumentValidator;
    expect(unknownRoutes(await validator.validateDocument(document))).toEqual([]);
  });
});
