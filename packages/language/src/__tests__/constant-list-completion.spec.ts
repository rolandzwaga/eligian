/**
 * Constant-list completion (spec 060 phase 1, FR-002, FR-003, FR-004, SC-002).
 *
 * At an operation parameter whose metadata type is a list of constants (an
 * easing, an insertion type), completion offers the list's values, quoted
 * outside a string and bare inside one, also in an unterminated call or string.
 * Every other argument position keeps the default completion.
 */

import type { LangiumDocument } from 'langium';
import { DefaultCompletionProvider } from 'langium/lsp';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompletionItem, CompletionParams, TextEdit } from 'vscode-languageserver';
import { constantListItems } from '../completion/argument-value-completion.js';
import {
  createTestContext,
  createTestContextWithMockFS,
  setupCSSRegistry,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const EASINGS = [
  'linear',
  'easeInQuad',
  'easeOutQuad',
  'easeInOutQuad',
  'easeInCubic',
  'easeOutCubic',
  'easeInOutCubic',
  'easeInSine',
  'easeOutSine',
  'easeInOutSine',
  'easeInExpo',
  'easeOutExpo',
  'easeInOutExpo',
];

/** A timed event whose start block holds `call`, the cursor marked by `|`. */
function inTimeline(call: string): string {
  return `timeline "t" in "#stage" using raf {\n  at 0s..1s [\n    ${call}\n  ] []\n}`;
}

/** An action body whose text ends at the cursor (no later quote or paren in the file). */
function atEndOfFile(call: string): string {
  return `action testAction() [\n  ${call}|`;
}

function insertedText(item: CompletionItem | undefined): string | undefined {
  return item?.insertText ?? (item?.textEdit as TextEdit | undefined)?.newText;
}

describe('constant-list completion', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function prepare(code: string, cssFileUri?: string) {
    const cursor = code.indexOf('|');
    const text = code.slice(0, cursor) + code.slice(cursor + 1);
    const uri = `file:///test/constant-list-completion-${counter++}.eligian`;
    if (cssFileUri) {
      ctx.services.Eligian.css.CSSRegistry.registerImports(uri, [cssFileUri]);
    }
    const document = await ctx.parse(text, { documentUri: uri });
    const params: CompletionParams = {
      textDocument: { uri },
      position: document.textDocument.positionAt(cursor),
    };
    return { document, params };
  }

  async function completeAt(code: string, cssFileUri?: string): Promise<CompletionItem[]> {
    const { document, params } = await prepare(code, cssFileUri);
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, params);
    return list?.items ?? [];
  }

  it('offers the 13 easings at argument 4', async () => {
    const items = await completeAt(inTimeline('animateParameter("t", "p", 0, 1, |)'));
    expect(items.map(item => item.label)).toEqual(EASINGS);
    for (const item of items) {
      expect(item.detail).toBe('easing');
    }
    expect(insertedText(items.find(item => item.label === 'linear'))).toBe('"linear"');
  });

  it('inside an open string: bare values', async () => {
    const items = await completeAt(inTimeline('animateParameter("t", "p", 0, 1, "ease|")'));
    expect(items.map(item => item.label)).toEqual(EASINGS);
    expect(insertedText(items.find(item => item.label === 'linear'))).toBe('linear');
  });

  it('in an unterminated call', async () => {
    const items = await completeAt(atEndOfFile('animateParameter("t", "p", 0, 1, '));
    expect(items.map(item => item.label)).toEqual(EASINGS);
  });

  it('in an unterminated string at the end of the file: bare values', async () => {
    const items = await completeAt(atEndOfFile('animateParameter("t", "p", 0, 1, "ease'));
    expect(items.map(item => item.label)).toEqual(EASINGS);
    expect(insertedText(items.find(item => item.label === 'linear'))).toBe('linear');
  });

  it('preselects the default (synthetic list)', () => {
    const items = constantListItems('p', [{ value: 'a' }, { value: 'b', isDefault: true }], false);
    expect(items.map(item => item.label)).toEqual(['a', 'b']);
    expect(items.filter(item => item.preselect === true).map(item => item.label)).toEqual(['b']);
  });

  it('is generic: setElementContent insertionType', async () => {
    const items = await completeAt(inTimeline('setElementContent("<p>x</p>", |)'));
    expect(items.map(item => item.label)).toEqual(['overwrite', 'append', 'prepend']);
    for (const item of items) {
      expect(item.detail).toBe('insertionType');
    }
  });

  it('leaves other argument positions to the default completion', async () => {
    setupCSSRegistry(ctx, 'file:///constant-list-styles.css');
    const cssItems = await completeAt(
      'styles "./constant-list-styles.css"\n\naction testAction [\n  addClass("|")\n]',
      'file:///constant-list-styles.css'
    );
    expect(cssItems.map(item => item.label)).toContain('button');

    const provider = ctx.services.Eligian.lsp.CompletionProvider;
    expect(provider).toBeDefined();
    for (const call of ['animateParameter(|)', 'setParameter(|)']) {
      const { document, params } = await prepare(inTimeline(call));
      const defaults = await DefaultCompletionProvider.prototype.getCompletion.call(
        provider,
        document,
        params
      );
      const defaultLabels = (defaults?.items ?? []).map(item => item.label);
      expect(defaultLabels.length).toBeGreaterThan(0);
      const actual = await provider?.getCompletion(document, params);
      expect((actual?.items ?? []).map(item => item.label)).toEqual(defaultLabels);
    }
  });
});

/**
 * Target completion (spec 060 phase 1, FR-014, FR-003 with A-4, SC-007 completion part):
 * at argument 0 of `setParameter` / `animateParameter` the declared parameter targets
 * come first, ahead of the default list, which stays whole.
 */
describe('target completion', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  const lottie = (target: string): string =>
    `selectElement("#a") addController("LottieController", "./a.json", "${target}")`;

  /** A program (cursor marked by `|`) and its libraries, in a directory of their own. */
  async function prepare(code: string, libraries: Record<string, string> = {}) {
    counter += 1;
    const dir = `file:///target-completion-${counter}`;
    const cursor = code.indexOf('|');
    const text = code.slice(0, cursor) + code.slice(cursor + 1);
    const uri = `${dir}/main.eligian`;
    const docs = await setupDocuments(ctx, [
      ...Object.entries(libraries).map(([name, content]) => ({ uri: `${dir}/${name}`, content })),
      { uri, content: text },
    ]);
    const document = docs.get(uri)!;
    const params: CompletionParams = {
      textDocument: { uri },
      position: document.textDocument.positionAt(cursor),
    };
    return { document, params };
  }

  async function complete(document: LangiumDocument, params: CompletionParams) {
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, params);
    return list?.items ?? [];
  }

  async function defaultLabels(document: LangiumDocument, params: CompletionParams) {
    const defaults = await DefaultCompletionProvider.prototype.getCompletion.call(
      ctx.services.Eligian.lsp.CompletionProvider,
      document,
      params
    );
    return (defaults?.items ?? []).map(item => item.label);
  }

  const targetLabels = (items: CompletionItem[]): string[] =>
    items.filter(item => item.detail === 'parameter target').map(item => item.label);

  /** `intro` declared twice (program and a private library action), `globe` once. */
  const declaringProgram = (call: string): ReturnType<typeof prepare> =>
    prepare(
      [
        'import { show } from "./lib.eligian"',
        'extensions "./h.ts" {',
        '  renderer Globe',
        '}',
        'timeline "t" in "#stage" using raf {',
        `  on enter [ ${lottie('intro')} selectElement("#c") addController("CanvasController", "Globe", "globe") show() ]`,
        `  at 0s..1s [ ${call} ] []`,
        '}',
      ].join('\n'),
      {
        'lib.eligian': [
          'library lib',
          `private action attach() [ ${lottie('intro')} ]`,
          'action show() [ attach() ]',
        ].join('\n'),
      }
    );

  it('setParameter offers the declared targets, sorted, unique, first', async () => {
    const { document, params } = await declaringProgram('setParameter(|)');

    const items = await complete(document, params);

    expect(targetLabels(items)).toEqual(['globe', 'intro']);
    expect(items.slice(0, 2).map(item => item.label)).toEqual(['globe', 'intro']);
    expect(insertedText(items[0])).toBe('"globe"');
  });

  it('animateParameter argument 0 offers the same targets', async () => {
    const { document, params } = await declaringProgram('animateParameter(|)');

    const items = await complete(document, params);

    expect(targetLabels(items)).toEqual(['globe', 'intro']);
    expect(items.slice(0, 2).map(item => item.label)).toEqual(['globe', 'intro']);
  });

  it('inside an open string: bare target names', async () => {
    const { document, params } = await declaringProgram('setParameter("gl|")');

    const items = await complete(document, params);

    expect(targetLabels(items)).toEqual(['globe', 'intro']);
    expect(insertedText(items[0])).toBe('globe');
  });

  it('target items join the default list', async () => {
    const { document, params } = await prepare(
      [
        'action f(name) [ setParameter(| ]',
        `timeline "t" in "#stage" using raf { on enter [ ${lottie('intro')} ] }`,
      ].join('\n')
    );
    const defaults = await defaultLabels(document, params);
    expect(defaults.length).toBeGreaterThan(0);

    const items = await complete(document, params);

    expect(items.map(item => item.label)).toEqual(['intro', ...defaults]);
    expect(items.map(item => item.label)).toContain('name');
    const sorted = [...items].sort((a, b) =>
      (a.sortText ?? a.label).localeCompare(b.sortText ?? b.label)
    );
    expect(sorted[0].label).toBe('intro');
  });

  it('no declared target: the default list unchanged', async () => {
    const { document, params } = await prepare(
      'timeline "t" in "#stage" using raf {\n  at 0s..1s [ setParameter(|) ] []\n}'
    );
    const defaults = await defaultLabels(document, params);
    expect(defaults.length).toBeGreaterThan(0);

    const items = await complete(document, params);

    expect(targetLabels(items)).toEqual([]);
    expect(items.map(item => item.label)).toEqual(defaults);
  });

  it('a host controller call does not add items', async () => {
    const { document, params } = await prepare(
      [
        'extensions "./host.ts" { controller Confetti(count: number) }',
        'timeline "t" in "#stage" using raf {',
        '  on enter [ selectElement("#a") addController("Confetti", 3) ]',
        '  at 0s..1s [ setParameter(|) ] []',
        '}',
      ].join('\n')
    );
    const defaults = await defaultLabels(document, params);

    const items = await complete(document, params);

    expect(targetLabels(items)).toEqual([]);
    expect(items.map(item => item.label)).toEqual(defaults);
  });
});
