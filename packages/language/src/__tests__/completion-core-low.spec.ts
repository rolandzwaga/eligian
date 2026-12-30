/**
 * Completion core regressions (audit 2026-10-22, low #32).
 *
 * - #32: custom-action completion items are cached (not rebuilt by an AST walk
 *   per completionFor call) and not built at all for CSS / event branches.
 */

import { describe, expect, test } from 'vitest';
import type { CompletionItem } from 'vscode-languageserver';
import { createTestContext } from './test-helpers.js';

const ctx = createTestContext();
let counter = 0;

async function completeAt(code: string): Promise<{ items: CompletionItem[]; text: string }> {
  const cursor = code.indexOf('|');
  const text = code.replace('|', '');
  const document = await ctx.parse(text, {
    documentUri: `file:///test/completion-core-${counter++}.eligian`,
  });
  await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
  const before = code.substring(0, cursor).split('\n');
  const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
    textDocument: { uri: document.uri.toString() },
    position: { line: before.length - 1, character: before[before.length - 1].length },
  });
  return { items: list?.items ?? [], text };
}

describe('action completion caching (#32)', () => {
  function spyOnCallableActions(): { calls: () => number; restore: () => void } {
    const scopeProvider = ctx.services.Eligian.references.ScopeProvider as unknown as {
      getCallableActions: (node: unknown) => unknown;
    };
    const original = scopeProvider.getCallableActions;
    let calls = 0;
    scopeProvider.getCallableActions = function (this: unknown, node: unknown) {
      calls++;
      return original.call(this, node);
    };
    return {
      calls: () => calls,
      restore: () => {
        scopeProvider.getCallableActions = original;
      },
    };
  }

  test('action items are built once for repeated requests on the same document', async () => {
    const text = 'action local [\n  \n]';
    const document = await ctx.parse(text, {
      documentUri: 'file:///test/completion-cache.eligian',
    });
    const params = {
      textDocument: { uri: document.uri.toString() },
      position: { line: 1, character: 2 },
    };
    const provider = ctx.services.Eligian.lsp.CompletionProvider;

    // Warm: resolves linking etc. and fills the cache
    const first = await provider?.getCompletion(document, params);
    expect(first?.items.map(i => i.label)).toContain('local (action)');

    const spy = spyOnCallableActions();
    try {
      const second = await provider?.getCompletion(document, params);
      const third = await provider?.getCompletion(document, params);
      expect(second?.items.map(i => i.label)).toContain('local (action)');
      expect(third?.items.map(i => i.label)).toContain('local (action)');
      expect(spy.calls()).toBe(0);
    } finally {
      spy.restore();
    }
  });

  test('action items are not built when completing inside a CSS string', async () => {
    const code = 'action local [\n  addClass("|")\n]';
    const cursor = code.indexOf('|');
    const document = await ctx.parse(code.replace('|', ''), {
      documentUri: 'file:///test/completion-cache-css.eligian',
    });
    const before = code.substring(0, cursor).split('\n');
    const spy = spyOnCallableActions();
    try {
      await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
        textDocument: { uri: document.uri.toString() },
        position: { line: before.length - 1, character: before[before.length - 1].length },
      });
      expect(spy.calls()).toBe(0);
    } finally {
      spy.restore();
    }
  });

  test('the cache is evicted when the document changes', async () => {
    const uri = 'file:///test/completion-cache-evict.eligian';
    const first = await completeAt('action alpha [\n  |\n]').then(r => r.items);
    expect(first.map(i => i.label)).toContain('alpha (action)');
    // A new parse of the same URI (new text) must not return stale items
    const document = await ctx.parse('action beta [\n  \n]', { documentUri: uri });
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument: { uri },
      position: { line: 1, character: 2 },
    });
    const labels = list?.items.map(i => i.label) ?? [];
    expect(labels).toContain('beta (action)');
    expect(labels).not.toContain('alpha (action)');
  });
});
