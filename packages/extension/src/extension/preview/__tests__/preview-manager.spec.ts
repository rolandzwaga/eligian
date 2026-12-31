/** The preview follows the editor without taking the keyboard focus from it (audit F091). */
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({
  editorChanged: (_editor: unknown): void => {},
  reveal: vi.fn(),
}));

vi.mock('vscode', () => ({
  window: {
    onDidChangeActiveTextEditor: (listener: (editor: unknown) => void) => {
      h.editorChanged = listener;
      return { dispose: () => {} };
    },
  },
}));

vi.mock('../PreviewPanel.js', () => ({
  PreviewPanel: class {
    reveal = h.reveal;
    viewColumn = 2;
    isActive = true;
    onDispose() {}
    dispose() {}
  },
}));

import type { ExtensionContext, Uri } from 'vscode';
import { PreviewManager } from '../PreviewManager.js';

const uri = { toString: () => 'file:///main.eligian' } as Uri;
const editor = (languageId: string, viewColumn = 1) => ({
  document: { languageId, uri },
  viewColumn,
});

beforeEach(() => {
  PreviewManager.disposeInstance();
  h.reveal.mockClear();
});

test('an editor that becomes active keeps the focus', () => {
  const manager = PreviewManager.getInstance({} as ExtensionContext);
  manager.showPreview(uri);

  h.editorChanged(editor('css'));
  expect(h.reveal).not.toHaveBeenCalled();
  h.editorChanged(editor('eligian'));
  expect(h.reveal.mock.calls).toEqual([[true]]);
});

test('an editor in the group of the preview is not covered by it', () => {
  const manager = PreviewManager.getInstance({} as ExtensionContext);
  manager.showPreview(uri);
  h.editorChanged(editor('eligian', 2));
  expect(h.reveal).not.toHaveBeenCalled();
});

test('the preview command takes the focus', () => {
  const manager = PreviewManager.getInstance({} as ExtensionContext);
  manager.showPreview(uri);
  manager.showPreview(uri);
  expect(h.reveal.mock.calls).toEqual([[]]);
});
