/**
 * A locale editor on a document whose text a spec can change, without VS Code: the document, the
 * panel and the provider. The spec itself mocks `vscode` and `LocaleFileWatcher.js`.
 */
import * as path from 'node:path';
import { vi } from 'vitest';
import * as vscode from 'vscode';
import { LocaleEditorProvider } from '../LocaleEditorProvider.js';

const packageRoot = path.resolve(__dirname, '..', '..', '..', '..');

export function setupEditor(initialText: string) {
  const state = { text: initialText };
  const document = {
    uri: vscode.Uri.file('/proj/locales.json'),
    getText: () => state.text,
    lineCount: 1,
    save: vi.fn().mockResolvedValue(true),
  };
  const postMessage = vi.fn();
  const panel = {
    webview: {
      options: {},
      html: '',
      postMessage,
      onDidReceiveMessage: vi.fn(),
      asWebviewUri: (uri: vscode.Uri) => uri,
      cspSource: 'csp',
    },
    onDidDispose: vi.fn(),
    dispose: vi.fn(),
  };
  const provider = new LocaleEditorProvider(vscode.Uri.file(packageRoot));
  return {
    state,
    document,
    panel,
    postMessage,
    provider,
    open: () => provider.resolveCustomTextEditor(document as never, panel as never, {} as never),
  };
}
