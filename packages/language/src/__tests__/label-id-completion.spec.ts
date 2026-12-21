/**
 * Label-ID completion (spec 060 FR-030, SC-018).
 *
 * The LabelController case is a snapshot of the completion as it was before spec 060 changed the
 * label-ID completion: it must never be regenerated (a failure is a defect, not a snapshot update).
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { LabelGroupMetadata } from '../type-system-typir/utils/label-registry.js';
import type { TestContext } from './test-helpers.js';
import { createTestContext, minimalProgram } from './test-helpers.js';

const LABELS: LabelGroupMetadata[] = [
  { id: 'iss.title', translationCount: 1, languageCodes: ['en-US'] },
  { id: 'iss.body', translationCount: 1, languageCodes: ['en-US'] },
];

describe('label-ID completion', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function completeAt(code: string, marker: string) {
    const source = code.replace(marker, marker.replace('|', ''));
    const document = await ctx.parse(source);
    const documentUri = document.uri.toString();

    const labelRegistry = ctx.services.Eligian.labels.LabelRegistry;
    labelRegistry.updateLabelsFile('file:///locales.json', LABELS);
    labelRegistry.registerImports(documentUri, 'file:///locales.json');

    const offset = code.indexOf(marker) + marker.indexOf('|');
    const position = document.textDocument.positionAt(offset);
    const completions = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument: { uri: documentUri },
      position,
    });
    return completions?.items ?? [];
  }

  it('LabelController: unchanged (snapshot)', async () => {
    const code = `languages {
  * "en-US" "English"
}
locales "./locales.json"
${minimalProgram({
  cssImport: false,
  actionBody: `
        selectElement("#header")
        addController("LabelController", "|")
      `,
  timelineBody: 'at 0s..1s testAction()',
})}`;

    const items = await completeAt(code, 'addController("LabelController", "|")');

    expect(
      items.map(({ label, insertText, detail, kind, sortText }) => ({
        label,
        insertText,
        detail,
        kind,
        sortText,
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "detail": "Label: iss.title",
          "insertText": "iss.title",
          "kind": 12,
          "label": "iss.title",
          "sortText": "0_iss.title",
        },
        {
          "detail": "Label: iss.body",
          "insertText": "iss.body",
          "kind": 12,
          "label": "iss.body",
          "sortText": "0_iss.body",
        },
      ]
    `);
  });

  /** A program whose action body holds `call`, with the languages and locales imports. */
  function programWith(call: string): string {
    return `languages {
  * "en-US" "English"
}
locales "./locales.json"
${minimalProgram({
  cssImport: false,
  actionBody: `
        selectElement("#header")
        ${call}
      `,
  timelineBody: 'at 0s..1s testAction()',
})}`;
  }

  /** Completion items at the end of `source` (the cursor is at the end of the file). */
  async function completeAtEnd(source: string) {
    return completeAt(`${source}|`, '|');
  }

  const isLabelItem = (item: { detail?: string }) => (item.detail ?? '').startsWith('Label:');

  it('PinnedLabelController translationKey', async () => {
    const marker = 'addController("PinnedLabelController", "globe", [0, 0, 1], "|")';
    const items = await completeAt(programWith(marker), marker);

    expect(items.map(item => item.label).sort()).toEqual(['iss.body', 'iss.title']);
    for (const item of items) {
      expect(item.insertText).toBe(item.label);
    }
  });

  it('PinnedLabelController translationKey: unterminated "iss.', async () => {
    const prefix = `languages {
  * "en-US" "English"
}
locales "./locales.json"
action testAction() [
  selectElement("#header")
  addController("PinnedLabelController", "globe", [0, 0, 1], "iss.`;

    // (1) the call ends the file at `"iss.` (C-10: detectContext gives no controller context)
    const atEnd = await completeAtEnd(prefix);
    expect(atEnd.map(item => item.label).sort()).toEqual(['iss.body', 'iss.title']);

    // (2) the same call followed by more program text that contains a `"`
    const followed = `${prefix}|
]
timeline "test" in "#container" using raf {
  at 0s..1s testAction()
}`;
    const items = await completeAt(followed, '"iss.|');
    expect(items.map(item => item.label).sort()).toEqual(['iss.body', 'iss.title']);
  });

  it('PinnedLabelController target: no label ids', async () => {
    const marker = 'addController("PinnedLabelController", "|")';
    const items = await completeAt(programWith(marker), marker);

    expect(items.filter(isLabelItem)).toEqual([]);
    expect(items.filter(item => item.detail === 'parameter target')).toEqual([]);
  });

  it('a non-labelId param: none', async () => {
    const anchorMarker = 'addController("PinnedLabelController", "globe", "|")';
    const anchorItems = await completeAt(programWith(anchorMarker), anchorMarker);
    expect(anchorItems.filter(isLabelItem)).toEqual([]);

    const urlMarker = 'addController("LottieController", "|")';
    const urlItems = await completeAt(programWith(urlMarker), urlMarker);
    expect(urlItems.filter(isLabelItem)).toEqual([]);
  });
});
