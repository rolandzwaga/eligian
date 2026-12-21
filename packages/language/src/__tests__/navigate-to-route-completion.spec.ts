/**
 * Route names in completion (spec 061 phase 2, FR-013; SC-007): after
 * `navigate to route`, in the first argument of `navigateToRoute(…)`, and the
 * `to route "…"` item after `navigate`.
 */
import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type CompletionItem,
  CompletionItemKind,
  type Diagnostic,
  InsertTextFormat,
  type TextEdit,
} from 'vscode-languageserver-protocol';
import { createTestContext, type TestContext } from './test-helpers.js';

const CURSOR = '<|>';

const ROUTES = { main: 'route "intro" at 0s', chapter: 'route "chapter-2" at 5s' };
const NO_ROUTES = { main: '', chapter: '' };

/** Timelines `Main` and `Chapter` with the given routes, and `body` in Main's `on enter` block. */
function program(body: string, routes = ROUTES): string {
  return `timeline "Main" in "#stage" using raf {
  ${routes.main}
  on enter [ ${body} ]
  at 0s..2s [ selectElement("#stage") ] []
}
timeline "Chapter" in "#chapter" using raf {
  ${routes.chapter}
  at 0s..9s [ selectElement("#chapter") ] []
}`;
}

function unknownRoutes(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  return diagnostics.filter(
    d => (d.code ?? (d.data as { code?: string } | undefined)?.code) === 'route-unknown'
  );
}

describe('route names in completion', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function itemsIn(document: LangiumDocument, offset: number): Promise<CompletionItem[]> {
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument: { uri: document.uri.toString() },
      position: document.textDocument.positionAt(offset),
    });
    return list?.items ?? [];
  }

  /** The items at `<|>`, and `apply`: the line of the cursor once an item is accepted. */
  async function completeAt(source: string) {
    const offset = source.indexOf(CURSOR);
    const document = await ctx.parse(source.replace(CURSOR, ''));
    const items = await itemsIn(document, offset);
    const apply = (item: CompletionItem): string => {
      const { range, newText } = item.textEdit as TextEdit;
      const text = document.textDocument.getText();
      const start = document.textDocument.offsetAt(range.start);
      const end = document.textDocument.offsetAt(range.end);
      const applied = text.slice(0, start) + newText + text.slice(end);
      return applied.split('\n')[range.start.line].trim();
    };
    return { items, labels: items.map(i => i.label), apply };
  }

  it.each([
    [
      'the string of the verb',
      'on click "#a" navigate to route "<|>"',
      'on click "#a" navigate to route "intro"',
    ],
    [
      'the verb without a quote',
      'on click "#a" navigate to route <|>',
      'on click "#a" navigate to route "intro"',
    ],
    [
      'a typed prefix',
      'on click "#a" navigate to route "in<|>"',
      'on click "#a" navigate to route "intro"',
    ],
    ['the string of the call', 'navigateToRoute("<|>")', 'navigateToRoute("intro")'],
    ['a prefix in the call', 'navigateToRoute("in<|>")', 'navigateToRoute("intro")'],
    ['a single-quoted string', "navigateToRoute('<|>')", 'navigateToRoute("intro")'],
    ['the call without a quote', 'navigateToRoute(<|>)', 'navigateToRoute("intro")'],
    ['a bare word in the call', 'navigateToRoute(intr<|>)', 'navigateToRoute("intro")'],
  ])('exactly the route names, in program order: %s', async (_where, body, accepted) => {
    const { items, labels, apply } = await completeAt(program(body));

    expect(labels).toEqual(['intro', 'chapter-2']);
    expect(items[0].detail).toContain('Main');
    expect(items[0].detail).toContain('0s');
    expect(items[1].detail).toContain('Chapter');
    expect(items[1].detail).toContain('5s');
    expect((items[0].textEdit as TextEdit).newText).toBe('"intro"');
    expect(apply(items[0])).toBe(`on enter [ ${accepted} ]`);
    // Clients sort by sortText: it keeps the program order
    expect((items[0].sortText ?? '') < (items[1].sortText ?? '')).toBe(true);
  });

  it('a route whose time is not known is offered without a position', async () => {
    const { items } = await completeAt(
      program('on click "#a" navigate to route "<|>"', {
        main: 'route "intro" at missing.start',
        chapter: '',
      })
    );
    expect(items.map(i => i.label)).toEqual(['intro']);
    expect(items[0].detail).toBe('Main · position unknown');
  });

  it.each([
    ['a constant reference', 'navigateToRoute(@<|>)'],
    ['the string of another call', 'selectElement("<|>")'],
    ['a second argument', 'navigateToRoute("intro", <|>)'],
  ])('not at %s', async (_where, body) => {
    const { labels } = await completeAt(program(body));
    expect(labels).not.toContain('intro');
    expect(labels).not.toContain('chapter-2');
  });

  it.each([
    'on click "#a" navigate to route "<|>"',
    'on click "#a" navigate to route <|>',
    'navigateToRoute("<|>")',
    'navigateToRoute(<|>)',
  ])('none in a library or in a program without routes: %s', async body => {
    const inLibrary = await completeAt(`library nav\naction go() [ ${body} ]`);
    const withoutRoutes = await completeAt(program(body, NO_ROUTES));
    for (const { labels } of [inLibrary, withoutRoutes]) {
      expect(labels).not.toContain('intro');
      expect(labels).not.toContain('chapter-2');
    }
  });

  it.each([
    ['with routes', ROUTES],
    ['without routes', NO_ROUTES],
  ])('after navigate: the timelines, then `to route "…"`, in a program %s', async (_w, routes) => {
    const { items, labels, apply } = await completeAt(
      program('on click "#a" navigate <|>', routes)
    );

    expect(labels).toEqual(['Main', 'Chapter', 'to route "…"']);
    const item = items[2];
    expect(item.kind).toBe(CompletionItemKind.Keyword);
    expect(item.insertTextFormat).toBe(InsertTextFormat.Snippet);
    expect(item.command?.command).toBe('editor.action.triggerSuggest');
    expect((items[1].sortText ?? '') < (item.sortText ?? '')).toBe(true);
    expect(apply(item)).toBe('on enter [ on click "#a" navigate to route "$1" ]');
  });

  it('the accepted item in a program without routes: one route-unknown that shows the declaration', async () => {
    const { diagnostics } = await ctx.parseAndValidate(
      program('on click "#a" navigate to route "x"', NO_ROUTES)
    );
    const unknown = unknownRoutes(diagnostics);
    expect(unknown).toHaveLength(1);
    expect(unknown[0].message).toContain('route "<name>" at <time>');
  });

  it('after navigate to: the keyword route, not the timelines', async () => {
    const { labels } = await completeAt(program('on click "#a" navigate to <|>'));
    expect(labels).toContain('route');
    expect(labels).not.toContain('Main');
    expect(labels).not.toContain('to route "…"');
  });

  it('isolation between two programs', async () => {
    const one = (route: string, target: string) =>
      program(`on click "#a" navigate to route "${target}"`, {
        main: `route "${route}" at 0s`,
        chapter: '',
      });
    const first = await ctx.parse(one('x', ''), { documentUri: 'file:///isolation-first.eligian' });
    await ctx.parse(one('y', 'y'), { documentUri: 'file:///isolation-second.eligian' });

    const offset = first.textDocument.getText().indexOf('route ""') + 'route "'.length;
    expect((await itemsIn(first, offset)).map(i => i.label)).toEqual(['x']);

    const { diagnostics } = await ctx.parseAndValidate(one('x', 'y'));
    expect(unknownRoutes(diagnostics)).toHaveLength(1);
  });
});
