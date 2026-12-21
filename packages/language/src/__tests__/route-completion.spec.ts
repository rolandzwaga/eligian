/**
 * Route completion (spec 061 FR-029, FR-036; SC-010, SC-018): the `route` keyword in a timeline
 * body only, and the locale keys inside a route's `label key "…"` string.
 */

import { expectCompletion } from 'langium/test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompletionList } from 'vscode-languageserver-protocol';
import type { LabelGroupMetadata } from '../type-system-typir/utils/label-registry.js';
import { createTestContext, type TestContext } from './test-helpers.js';

const LABELS: LabelGroupMetadata[] = [
  { id: 'menu.chapter3', translationCount: 1, languageCodes: ['en-US'] },
  { id: 'menu.credits', translationCount: 1, languageCodes: ['en-US'] },
];

const LANGUAGES = `languages {
  * "en-US" "English"
}`;

describe('route completion (spec 061)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  describe('the route keyword', () => {
    const completion = () => expectCompletion(ctx.services.Eligian);

    async function labelsAt(text: string): Promise<string[]> {
      let labels: string[] = [];
      await completion()({
        text,
        index: 0,
        assert: (completions: CompletionList) => {
          labels = completions.items.map(i => i.label);
        },
      });
      return labels;
    }

    it('route is offered in a timeline body', async () => {
      const labels = await labelsAt(
        'timeline "t" in "#a" using raf {\n  at 0s..1s [ selectElement("#a") ] []\n  <|>\n}'
      );
      expect(labels).toContain('route');
    });

    it.each([
      ['program level', '<|>'],
      ['library', 'library l\n<|>'],
      ['const name', 'const <|>'],
    ])('route is not offered at %s', async (_where, text) => {
      const labels = await labelsAt(text);
      expect(labels).not.toContain('route');
    });
  });

  describe('locale keys in label key', () => {
    async function completeAt(code: string, marker: string, register = true) {
      const source = code.replace(marker, marker.replace('|', ''));
      const document = await ctx.parse(source);
      const documentUri = document.uri.toString();

      const labelRegistry = ctx.services.Eligian.labels.LabelRegistry;
      labelRegistry.updateLabelsFile('file:///locales.json', LABELS);
      if (register) {
        labelRegistry.registerImports(documentUri, 'file:///locales.json');
      }

      const offset = code.indexOf(marker) + marker.indexOf('|');
      const position = document.textDocument.positionAt(offset);
      const completions = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(
        document,
        { textDocument: { uri: documentUri }, position }
      );
      return (completions?.items ?? []).map(i => i.label);
    }

    const program = (routeLine: string, locales = true) => `${LANGUAGES}
${locales ? 'locales "./locales.json"\n' : ''}timeline "t" in "#a" using raf {
  at 0s..1s [ selectElement("#a") ] []
  ${routeLine}
}`;

    it('label key offers the locale keys', async () => {
      const marker = 'label key "|"';
      const labels = await completeAt(program(`route "x" at 5s ${marker}`), marker);
      expect(labels).toContain('menu.chapter3');
      expect(labels).toContain('menu.credits');
    });

    it('label key offers the locale keys in an unterminated string', async () => {
      const marker = 'label key "|';
      const code = `${LANGUAGES}
locales "./locales.json"
timeline "t" in "#a" using raf {
  route "x" at 5s ${marker}`;
      const labels = await completeAt(code, marker);
      expect(labels).toContain('menu.chapter3');
      expect(labels).toContain('menu.credits');
    });

    it('no locales import: no keys', async () => {
      const marker = 'label key "|"';
      const labels = await completeAt(program(`route "x" at 5s ${marker}`, false), marker, false);
      expect(labels).not.toContain('menu.chapter3');
      expect(labels).not.toContain('menu.credits');
    });

    it.each([
      ['label text', 'route "x" at 5s label "|"', 'label "|"'],
      ['route name', 'route "|" at 5s', 'route "|"'],
    ])('no keys in the %s', async (_where, routeLine, marker) => {
      const labels = await completeAt(program(routeLine), marker);
      expect(labels).not.toContain('menu.chapter3');
      expect(labels).not.toContain('menu.credits');
    });
  });
});
