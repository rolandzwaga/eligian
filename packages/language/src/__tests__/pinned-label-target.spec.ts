/**
 * `PinnedLabelController`'s `target` (spec 060 phase 3, FR-029 as amended by A-3, SC-027).
 *
 * At argument 1 of `addController("PinnedLabelController", …)` the program's
 * `CanvasController` targets are offered (quoted outside a string, bare inside one);
 * `LottieController` targets are not. A string-literal target that no `CanvasController`
 * of the program declares is an `unknown-parameter-target` warning, unless the
 * projection-target set is open (a non-literal `CanvasController` target, or a host
 * controller call) or the document is a library on its own.
 */

import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CompletionItem, CompletionParams, Diagnostic, TextEdit } from 'vscode-languageserver';
import {
  createTestContext,
  createTestContextWithMockFS,
  getWarnings,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const DECL = 'extensions "./h.ts" {\n  renderer Globe\n}';
const CANVAS_INIT =
  'init [\n  selectElement("#stage")\n  addController("CanvasController", "Globe", "scene")\n]';
const CANVAS = `${DECL}\n${CANVAS_INIT}`;
const LOTTIE = 'selectElement("#stage") addController("LottieController", "./a.json", "anim")';

/** A program: `head` (declarations, init), then `call` in a timeline `at` block. */
function program(head: string, call: string): string {
  return `${head}\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [\n    selectElement("#stage")\n    ${call}\n  ] []\n}`;
}

function insertedText(item: CompletionItem | undefined): string | undefined {
  return item?.insertText ?? (item?.textEdit as TextEdit | undefined)?.newText;
}

const targetItems = (items: CompletionItem[]): CompletionItem[] =>
  items.filter(item => item.detail === 'parameter target');

describe('PinnedLabelController target', () => {
  describe('completion', () => {
    let ctx: TestContext;
    let counter = 0;

    beforeAll(() => {
      ctx = createTestContext();
    });

    async function completeAt(code: string): Promise<CompletionItem[]> {
      const cursor = code.indexOf('|');
      const text = code.slice(0, cursor) + code.slice(cursor + 1);
      const uri = `file:///test/pinned-label-target-${counter++}.eligian`;
      const document = await ctx.parse(text, { documentUri: uri });
      const params: CompletionParams = {
        textDocument: { uri },
        position: document.textDocument.positionAt(cursor),
      };
      const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(
        document,
        params
      );
      return list?.items ?? [];
    }

    it('CanvasController targets', async () => {
      const items = await completeAt(program(CANVAS, 'addController("PinnedLabelController", |)'));

      expect(items[0].label).toBe('scene');
      expect(items[0].detail).toBe('parameter target');
      expect(items[0].insertText).toBe('"scene"');
    });

    it('inside a string', async () => {
      const items = await completeAt(
        program(CANVAS, 'addController("PinnedLabelController", "|")')
      );

      expect(items[0].label).toBe('scene');
      expect(insertedText(items[0])).toBe('scene');
    });

    it('not Lottie targets', async () => {
      const items = await completeAt(
        program(CANVAS, `${LOTTIE}\n    addController("PinnedLabelController", |)`)
      );

      expect(items.filter(item => item.label === 'anim')).toEqual([]);
    });

    it('none declared', async () => {
      const items = await completeAt(
        program(
          `${DECL}\ninit [\n  selectElement("#stage")\n]`,
          'addController("PinnedLabelController", |)'
        )
      );

      expect(targetItems(items)).toEqual([]);
    });
  });

  describe('warning', () => {
    let ctx: TestContext;
    let counter = 0;

    beforeAll(() => {
      ctx = createTestContextWithMockFS();
    });

    const targetWarnings = (doc: LangiumDocument): Diagnostic[] =>
      getWarnings(doc).filter(
        d => (d.data as { code?: string } | undefined)?.code === 'unknown-parameter-target'
      );

    /** A program (and its libraries) in a directory of its own (the workspace is shared). */
    const setup = async (body: string, libraries: Record<string, string> = {}) => {
      counter += 1;
      const dir = `file:///pinned-target-${counter}`;
      const docs = await setupDocuments(ctx, [
        ...Object.entries(libraries).map(([name, content]) => ({
          uri: `${dir}/${name}`,
          content,
        })),
        { uri: `${dir}/main.eligian`, content: body },
      ]);
      return { dir, docs, program: docs.get(`${dir}/main.eligian`)! };
    };

    const pinned = (target: string): string =>
      `addController("PinnedLabelController", ${target}, [0, 0, 0])`;

    it('declared: none', async () => {
      const { program: doc } = await setup(program(CANVAS, pinned('"scene"')));

      expect(targetWarnings(doc)).toHaveLength(0);
    });

    it('misspelt: did-you-mean', async () => {
      const { program: doc } = await setup(program(CANVAS, pinned('"scen"')));

      const warnings = targetWarnings(doc);

      expect(warnings).toHaveLength(1);
      expect(doc.textDocument.getText(warnings[0].range)).toBe('"scen"');
      expect(warnings[0].message).toContain('Did you mean: scene?');
      expect(warnings[0].message).toContain('CanvasController');
      expect(warnings[0].message).not.toContain('LottieController');
    });

    it('declared only by a LottieController', async () => {
      const { program: doc } = await setup(
        program(CANVAS, `${LOTTIE}\n    selectElement("#stage")\n    ${pinned('"anim"')}`)
      );

      expect(targetWarnings(doc)).toHaveLength(1);
    });

    it('non-literal target: none', async () => {
      const { program: doc } = await setup(program(`const t = "x"\n${CANVAS}`, pinned('t')));

      expect(targetWarnings(doc)).toHaveLength(0);
    });

    it.each([
      [
        'constant CanvasController target',
        `const t = "scene"\n${DECL}\ninit [\n  selectElement("#stage")\n  addController("CanvasController", "Globe", t)\n]`,
      ],
      [
        'host controller',
        `extensions "./h.ts" {\n  renderer Globe\n  controller Pulse()\n}\ninit [\n  selectElement("#stage")\n  addController("CanvasController", "Globe", "scene")\n  selectElement("#stage")\n  addController("Pulse")\n]`,
      ],
    ])('open set (%s): none', async (_name, head) => {
      const { program: doc } = await setup(program(head, pinned('"scen"')));

      expect(targetWarnings(doc)).toHaveLength(0);
    });

    it('a library on its own: none', async () => {
      const { docs, dir } = await setup(program(CANVAS, pinned('"scene"')), {
        'lib.eligian': `library lib\naction show() [\n  selectElement("#stage")\n  ${pinned('"scen"')}\n]`,
      });
      const library = docs.get(`${dir}/lib.eligian`)!;

      expect(targetWarnings(library)).toHaveLength(0);
    });
  });
});
