/** The preview follows the editor without taking the keyboard focus from it (audit F091). */
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({
  /** By document: what its preview sends, what it was given, and closing it */
  panels: new Map<string, any>(),
  editorChanged: (_editor: unknown): void => {},
  reveal: vi.fn(),
}));

vi.mock('vscode', async importOriginal => ({
  ...(await importOriginal<typeof import('vscode')>()),
  window: {
    onDidChangeActiveTextEditor: (listener: (editor: unknown) => void) => {
      h.editorChanged = listener;
      return { dispose: () => {} };
    },
  },
}));

vi.mock('../PreviewPanel.js', () => ({
  PreviewPanel: class {
    delivered: unknown[] = [];
    send = (_channel: unknown, _data: unknown): void => {};
    close = (): void => {};
    constructor(document: unknown) {
      h.panels.set(String(document), this);
    }
    reveal = h.reveal;
    viewColumn = 2;
    isActive = true;
    onDispose(close: () => void) {
      this.close = close;
    }
    onPresentationMessage(send: (channel: unknown, data: unknown) => void) {
      this.send = send;
    }
    deliverMessage(channel: string, data: unknown) {
      this.delivered.push([channel, data]);
    }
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

test('the previews hear each other, until one is closed', () => {
  const manager = PreviewManager.getInstance({} as ExtensionContext);
  const [stage, phone, other] = ['stage', 'phone', 'other'].map(name => {
    manager.showPreview({ toString: () => name } as Uri);
    return h.panels.get(name);
  });
  phone.send('quiz', { vote: 'A' });
  expect(stage.delivered).toEqual([['quiz', { vote: 'A' }]]);
  expect(phone.delivered).toEqual([]);

  // Not a channel: nothing to pass on
  phone.send(undefined, {});
  expect(stage.delivered).toHaveLength(1);

  other.close();
  stage.send('quiz', 1);
  expect(phone.delivered).toEqual([['quiz', 1]]);
  expect(other.delivered).toHaveLength(1);
});
